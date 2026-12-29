import { describe, expect, it } from "vitest";
import {
  ALLOWED_REQUESTS,
  BRANCH_PREFIX,
  isAllowed,
  LOOKBACK_MS,
  parseArgs,
  redact,
  run,
  TARGETS,
  type Db,
  type Deps,
  type SessionRow,
} from "../scripts/neon-restore-rehearsal";
import type { CurlResult } from "../scripts/lib/curl-json";

/**
 * #438: the Neon restore rehearsal, driven through `run()` with a fake curl runner and a fake
 * database. Nothing here touches the network or a database. The cases cover R9-R14: the fixed
 * targets, the production refusal, the step order, the always-delete, the request allowlist and
 * redaction.
 */

const KEY = "napi_FAKEkey1234567890abcdef";
const PASSWORD = "pw_FAKE_secret_77";
const HOST = "ep-damp-snow-zamr1xa5.c-2.eu-west-2.aws.neon.tech";
const PARENT_URL = `postgresql://app_owner:${PASSWORD}@${HOST.replace(".c-2", "-pooler.c-2")}/neondb?sslmode=require`;
const BRANCH_URI = `postgresql://app_owner:${PASSWORD}@ep-branch-ro.c-2.eu-west-2.aws.neon.tech/neondb`;
const NOW = Date.UTC(2026, 11, 29, 14, 0, 0);
const NEWEST: SessionRow = { id: "sess-newest", createdAt: new Date(NOW - 30 * 60_000) };
const PROJECT = TARGETS.shoplocal.projectId;

type Call = { method: string; path: string; body?: unknown; args: string[] };

const http = (status: number, body: unknown): CurlResult => ({
  code: 0,
  stdout: `HTTP/1.1 ${status} X\r\n\r\n${JSON.stringify(body)}`,
  stderr: "",
});

type Opts = {
  vars?: Record<string, Record<string, string> | null>;
  productionHosts?: string[];
  endpointHosts?: string[];
  retentionS?: number;
  newest?: SessionRow | null;
  branch?: { exists: boolean; newer: number; older: number };
  postFails?: boolean;
  dbThrowsOnBranch?: boolean;
};

function harness(o: Opts = {}) {
  const calls: Call[] = [];
  const out: string[] = [];
  const err: string[] = [];
  const opened: string[] = [];
  let clock = NOW;
  let deleted = false;
  const runner = (args: string[]): CurlResult => {
    const method = args[args.indexOf("-X") + 1];
    const url = args[args.length - 1];
    const prefix = `https://console.neon.tech/api/v2/projects/${PROJECT}`;
    const path = url.startsWith(prefix) ? url.slice(prefix.length) : `FOREIGN:${url}`;
    const at = args.indexOf("--data-raw");
    calls.push({ method, path, args, body: at >= 0 ? JSON.parse(args[at + 1]) : undefined });
    if (method === "GET" && path === "")
      return http(200, { project: { history_retention_seconds: o.retentionS ?? 21600 } });
    if (method === "GET" && path === "/endpoints")
      return http(200, {
        endpoints: (o.endpointHosts ?? [HOST]).map((h, i) => ({
          id: `ep-${i}`,
          host: h,
          branch_id: "br-main",
        })),
      });
    if (method === "GET" && path === "/branches")
      return http(200, {
        branches: [
          { id: "br-main", name: "staging", default: true },
          ...(deleted || !calls.some((c) => c.method === "POST")
            ? []
            : [{ id: "br-new-1", name: "x" }]),
        ],
      });
    if (method === "POST" && path === "/branches") {
      if (o.postFails) return http(500, { message: "boom" });
      return http(201, {
        branch: {
          id: "br-new-1",
          name: (calls.at(-1)!.body as { branch: { name: string } }).branch.name,
        },
        endpoints: [{ id: "ep-new-ro" }],
        operations: [{ id: "op-1" }],
      });
    }
    if (method === "GET" && path.startsWith("/operations/"))
      return http(200, { operation: { status: "finished" } });
    if (method === "GET" && path.startsWith("/connection_uri?"))
      return http(200, { uri: BRANCH_URI });
    if (method === "DELETE" && path === "/branches/br-new-1") {
      deleted = true;
      return http(200, { branch: { id: "br-new-1" } });
    }
    return http(404, { message: "unexpected" });
  };
  const b = o.branch ?? { exists: false, newer: 0, older: 12 };
  const openDb = (url: string): Db => {
    opened.push(url);
    const isBranch = url === BRANCH_URI;
    return {
      newestSession: async () => (o.newest === undefined ? NEWEST : o.newest),
      sessionExists: async () => {
        if (isBranch && o.dbThrowsOnBranch) throw new Error(`connect failed to ${BRANCH_URI}`);
        return isBranch ? b.exists : true;
      },
      countSessionsAfter: async () => (isBranch ? b.newer : 5),
      countSessionsAtOrBefore: async () => (isBranch ? b.older : 40),
      close: async () => {},
    };
  };
  const vars = o.vars ?? {
    "secrets/neon-staging.vars": {
      NEON_API_KEY_SHOPLOCAL_STAGING: KEY,
      NEON_API_KEY_AFC_STAGING: "napi_other",
    },
    "secrets/merqify-staging.vars": { DIRECT_URL: PARENT_URL },
  };
  const deps: Deps = {
    runner,
    sleep: async (ms) => {
      clock += ms;
    },
    now: () => clock,
    out: (l) => out.push(l),
    err: (l) => err.push(l),
    readVars: (p) => vars[p] ?? null,
    productionHosts: () => new Set(o.productionHosts ?? []),
    openDb,
  };
  return {
    calls,
    out,
    err,
    opened,
    exec: (argv: string[]) => run(argv, deps),
    deletes: () => calls.filter((c) => c.method === "DELETE"),
    posts: () => calls.filter((c) => c.method === "POST"),
    assertNoLeak() {
      const text = [...out, ...err].join("\n");
      for (const s of [KEY, PASSWORD, BRANCH_URI, PARENT_URL]) expect(text).not.toContain(s);
      for (const c of calls) expect(c.args.join(" ")).not.toContain(KEY);
    },
  };
}

describe("fixed targets (R9)", () => {
  it("prints help and exits 0", async () => {
    const h = harness();
    expect(await h.exec(["--help"])).toBe(0);
  });

  it("refuses any other target, before any network call", async () => {
    for (const t of ["production", "shoplocal-production", "__proto__"]) {
      const h = harness();
      expect(await h.exec(["--target", t])).not.toBe(0);
      expect(h.calls).toHaveLength(0);
    }
  });

  it("accepts no project, key or URL argument", () => {
    expect(parseArgs(["--target", "shoplocal", "--project", "x"]).mode).toBe("error");
    expect(parseArgs(["--target", "shoplocal", "--url", "postgres://x"]).mode).toBe("error");
  });

  it("holds exactly the two staging projects", () => {
    expect(TARGETS).toEqual({
      shoplocal: expect.objectContaining({ projectId: "bitter-rice-10528239" }),
      afc: expect.objectContaining({ projectId: "damp-butterfly-04422747" }),
    });
    expect(Object.isFrozen(TARGETS)).toBe(true);
  });
});

describe("staging only (R10)", () => {
  it("refuses a host from a production vars file, before any network call", async () => {
    const h = harness({ productionHosts: [HOST] });
    expect(await h.exec(["--target", "shoplocal"])).not.toBe(0);
    expect(h.calls).toHaveLength(0);
  });

  it("refuses a URL whose host is not an endpoint of the project, with no branch POST", async () => {
    const h = harness({ endpointHosts: ["ep-somewhere-else.c-2.eu-west-2.aws.neon.tech"] });
    expect(await h.exec(["--target", "shoplocal"])).not.toBe(0);
    expect(h.posts()).toHaveLength(0);
  });

  it("refuses when the staging key is missing", async () => {
    const h = harness({
      vars: { "secrets/merqify-staging.vars": { DIRECT_URL: PARENT_URL } },
    });
    expect(await h.exec(["--target", "shoplocal"])).not.toBe(0);
    expect(h.calls).toHaveLength(0);
  });
});

describe("the rehearsal (R11, R13)", () => {
  it("passes, branching at the newest row minus 60s with one read-only endpoint", async () => {
    const h = harness();
    expect(await h.exec(["--target", "shoplocal"])).toBe(0);
    const post = h.posts()[0].body as {
      branch: { name: string; parent_id: string; parent_timestamp: string };
      endpoints: { type: string }[];
    };
    expect(post.branch.parent_timestamp).toBe(
      new Date(NEWEST.createdAt.getTime() - LOOKBACK_MS).toISOString(),
    );
    expect(post.branch.parent_id).toBe("br-main");
    expect(post.branch.name.startsWith(`${BRANCH_PREFIX}shoplocal-`)).toBe(true);
    expect(post.endpoints).toEqual([{ type: "read_only" }]);
    expect(h.opened).toEqual([PARENT_URL, BRANCH_URI]);
    expect(h.out.join("\n")).toContain("PROOF PASSED");
    expect(h.deletes()).toHaveLength(1);
    h.assertNoLeak();
  });

  it("refuses when T is outside the history window, with no branch POST", async () => {
    const h = harness({ retentionS: 60 * 20 });
    expect(await h.exec(["--target", "shoplocal"])).not.toBe(0);
    expect(h.err.join("\n")).toContain("sign in on the staging host and re-run");
    expect(h.posts()).toHaveLength(0);
  });

  it("fails when the newest row is present on the branch", async () => {
    const h = harness({ branch: { exists: true, newer: 0, older: 12 } });
    expect(await h.exec(["--target", "shoplocal"])).toBe(1);
  });

  it("fails when the branch has rows newer than T", async () => {
    const h = harness({ branch: { exists: false, newer: 2, older: 12 } });
    expect(await h.exec(["--target", "shoplocal"])).toBe(1);
  });

  it("fails on an empty branch (no rows at or before T)", async () => {
    const h = harness({ branch: { exists: false, newer: 0, older: 0 } });
    expect(await h.exec(["--target", "shoplocal"])).toBe(1);
  });

  it("redacts connection URIs, keys and named secrets", () => {
    expect(redact(`x ${BRANCH_URI} y ${KEY} z`)).toBe("x <connection-uri> y <neon-key> z");
    expect(redact("abc SECRET def", ["SECRET"])).toBe("abc <secret> def");
  });
});

describe("always delete, never restore (R12)", () => {
  it("deletes the created branch after a failed proof", async () => {
    const h = harness({ branch: { exists: true, newer: 3, older: 12 } });
    expect(await h.exec(["--target", "shoplocal"])).toBe(1);
    expect(h.deletes().map((c) => c.path)).toEqual(["/branches/br-new-1"]);
  });

  it("deletes the created branch when reading it throws, and leaks no URI", async () => {
    const h = harness({ dbThrowsOnBranch: true });
    expect(await h.exec(["--target", "shoplocal"])).toBe(1);
    expect(h.deletes()).toHaveLength(1);
    h.assertNoLeak();
  });

  it("deletes nothing when the create fails", async () => {
    const h = harness({ postFails: true });
    expect(await h.exec(["--target", "shoplocal"])).toBe(1);
    expect(h.deletes()).toHaveLength(0);
  });

  it("sends only requests from the allowed set", async () => {
    const h = harness();
    await h.exec(["--target", "shoplocal"]);
    for (const c of h.calls) expect(isAllowed(c.method as "GET", c.path)).toBe(true);
  });

  it("has no restore, reset or default-branch request in its allowlist", () => {
    for (const path of [
      "/branches/br-main/restore",
      "/branches/br-main/reset",
      "/branches/br-main/set_as_default",
      "/branches/br-main/set_as_primary",
    ])
      for (const method of ["GET", "POST", "DELETE"] as const)
        expect(isAllowed(method, path)).toBe(false);
    expect(ALLOWED_REQUESTS.filter((r) => r.method === "DELETE")).toHaveLength(1);
    expect(isAllowed("POST", "")).toBe(false);
  });
});
