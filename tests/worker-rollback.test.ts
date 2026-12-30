import { describe, expect, it } from "vitest";
import {
  chooseRollbackTarget,
  FORWARD_MESSAGE,
  HEALTH_TIMEOUT_MS,
  parseArgs,
  ROLLBACK_MESSAGE,
  run,
  WORKERS,
  type Deployment,
  type Deps,
} from "../scripts/worker-rollback";
import {
  buildCurlCall,
  curlJson,
  MAX_ATTEMPTS,
  splitStatus,
  TransportError,
  type CurlResult,
} from "../scripts/lib/curl-json";

/**
 * #438: the Worker rollback script, driven through `run()` with a fake curl runner that routes on
 * method and URL. Nothing here touches the network. Every `run()` case also checks that the fake
 * token never reaches curl's argument list or the script's output (R3).
 */

const TOKEN = "cf_FAKE_token_5b4a3c2d";
const VARS = `CLOUDFLARE_API_TOKEN="${TOKEN}"\nCLOUDFLARE_ACCOUNT_ID=acct123\n`;
const WORKER = "aheed-store-staging";
const HEALTH = WORKERS[WORKER].healthUrl;

type Call = { method: string; url: string; args: string[]; stdin: string; body?: unknown };

const http = (status: number, body: unknown): CurlResult => ({
  code: 0,
  stdout: `HTTP/1.1 ${status} X\r\ncontent-type: application/json\r\n\r\n${JSON.stringify(body)}`,
  stderr: "",
});
const cf = (result: unknown) => http(200, { success: true, errors: [], result });
const reset: CurlResult = { code: 35, stdout: "", stderr: "curl: (35) Recv failure" };

const dep = (id: string, created: string, versions: [string, number][]) => ({
  id,
  created_on: created,
  versions: versions.map(([version_id, percentage]) => ({ version_id, percentage })),
});
const version = (id: string, number: number, commit: string | null, secrets = ["A", "B"]) => ({
  id,
  number,
  resources: {
    bindings: [
      ...(commit ? [{ type: "plain_text", name: "GIT_COMMIT_SHA", text: commit }] : []),
      ...secrets.map((name) => ({ type: "secret_text", name })),
      { type: "plain_text", name: "APP_ENV", text: "staging" },
    ],
  },
});

/** Three versions; the current deployment serves v3, the previous one v1. v2 never deployed. */
const DEPLOYMENTS = [
  dep("d-current", "2026-12-29T09:28:00Z", [["v3", 100]]),
  dep("d-previous", "2026-12-29T09:04:00Z", [["v1", 100]]),
];
const VERSIONS: Record<string, ReturnType<typeof version>> = {
  v1: version("v1", 1, "aaa1111"),
  v2: version("v2", 2, "bbb2222"),
  v3: version("v3", 3, "ccc3333"),
};

type Routes = {
  deployments?: () => unknown[];
  versions?: Record<string, ReturnType<typeof version>>;
  post?: (call: Call) => CurlResult;
  health?: (n: number) => CurlResult;
};

function harness(routes: Routes = {}, vars: string | null = VARS) {
  const calls: Call[] = [];
  const out: string[] = [];
  const err: string[] = [];
  let clock = Date.UTC(2026, 11, 29, 14, 0, 0);
  let healthN = 0;
  const versions = routes.versions ?? VERSIONS;
  const runner = (args: string[], stdin: string): CurlResult => {
    const method = args[args.indexOf("-X") + 1];
    const url = args[args.length - 1];
    const bodyAt = args.indexOf("--data-raw");
    const call: Call = {
      method,
      url,
      args,
      stdin,
      body: bodyAt >= 0 ? JSON.parse(args[bodyAt + 1]) : undefined,
    };
    calls.push(call);
    if (url === HEALTH) {
      healthN++;
      return routes.health
        ? routes.health(healthN)
        : http(200, { commit: "aaa1111", db: { ok: true } });
    }
    if (method === "POST") return routes.post ? routes.post(call) : cf({ id: "d-new" });
    if (url.endsWith("/deployments"))
      return cf({ deployments: (routes.deployments ?? (() => DEPLOYMENTS))() });
    if (url.includes("/versions?per_page="))
      return cf({ items: Object.keys(versions).map((id) => ({ id })) });
    const m = /\/versions\/([^/?]+)$/.exec(url);
    if (m && versions[m[1]]) return cf(versions[m[1]]);
    return http(404, { success: false, errors: [{ message: "not found" }] });
  };
  const deps: Deps = {
    runner,
    sleep: async (ms) => {
      clock += ms;
    },
    now: () => clock,
    out: (l) => out.push(l),
    err: (l) => err.push(l),
    readVars: (p) =>
      p === WORKERS[WORKER].varsFile && vars !== null
        ? Object.fromEntries(
            vars
              .trim()
              .split("\n")
              .map((l) => {
                const [k, ...v] = l.split("=");
                return [k, v.join("=").replace(/^"|"$/g, "")];
              }),
          )
        : null,
  };
  return {
    calls,
    out,
    err,
    posts: () => calls.filter((c) => c.method === "POST"),
    exec: (argv: string[]) => run(argv, deps),
    assertNoLeak() {
      for (const c of calls) expect(c.args.join(" ")).not.toContain(TOKEN);
      expect(out.join("\n")).not.toContain(TOKEN);
      expect(err.join("\n")).not.toContain(TOKEN);
    },
  };
}

describe("arguments and the Worker table (R1, R2)", () => {
  it("prints help and exits 0", async () => {
    const h = harness();
    expect(await h.exec(["--help"])).toBe(0);
    expect(h.out.join("\n")).toContain("--rollback");
  });

  it("requires --worker and exactly one mode", () => {
    expect(parseArgs(["--status"]).mode).toBe("error");
    expect(parseArgs(["--worker", WORKER]).mode).toBe("error");
    expect(parseArgs(["--worker", WORKER, "--status", "--rollback"]).mode).toBe("error");
    expect(parseArgs(["--worker", WORKER, "--forward"]).mode).toBe("error");
    expect(parseArgs(["--worker", WORKER, "--bogus"]).mode).toBe("error");
  });

  it("refuses any Worker outside the four, before any network call", async () => {
    for (const name of ["aheed-store", "some-other", "afc-store-staging-x", "__proto__"]) {
      const h = harness();
      expect(await h.exec(["--worker", name, "--status"])).not.toBe(0);
      expect(h.calls).toHaveLength(0);
    }
  });

  it("holds exactly the four app Workers, each with its own vars file and health URL", () => {
    expect(Object.keys(WORKERS).sort()).toEqual([
      "afc-store-production",
      "afc-store-staging",
      "aheed-store-production",
      "aheed-store-staging",
    ]);
    expect(Object.isFrozen(WORKERS)).toBe(true);
  });
});

describe("credentials (R3)", () => {
  it("refuses a vars file missing CLOUDFLARE_ACCOUNT_ID, before any network call", async () => {
    const h = harness({}, `CLOUDFLARE_API_TOKEN="${TOKEN}"\n`);
    expect(await h.exec(["--worker", WORKER, "--status"])).not.toBe(0);
    expect(h.calls).toHaveLength(0);
  });

  it("refuses a missing vars file", async () => {
    const h = harness({}, null);
    expect(await h.exec(["--worker", WORKER, "--status"])).not.toBe(0);
    expect(h.calls).toHaveLength(0);
  });

  it("sends the token on stdin only", async () => {
    const h = harness();
    await h.exec(["--worker", WORKER, "--status"]);
    expect(h.calls.length).toBeGreaterThan(0);
    for (const c of h.calls) {
      expect(c.stdin).toContain(TOKEN);
      expect(c.args).toContain("-K");
    }
    h.assertNoLeak();
  });
});

describe("curl helper (R4)", () => {
  it("retries a transport failure and returns the parsed JSON", async () => {
    let n = 0;
    const r = await curlJson(
      { runner: () => (++n < 3 ? reset : http(200, { a: 1 })), sleep: async () => {} },
      { method: "GET", url: "https://x" },
    );
    expect(n).toBe(3);
    expect(r).toMatchObject({ status: 200, json: { a: 1 } });
  });

  it("gives up after MAX_ATTEMPTS", async () => {
    let n = 0;
    await expect(
      curlJson({ runner: () => (n++, reset), sleep: async () => {} }, { method: "GET", url: "x" }),
    ).rejects.toBeInstanceOf(TransportError);
    expect(n).toBe(MAX_ATTEMPTS);
  });

  it("retries a before-send POST only on codes where nothing was sent", async () => {
    let n = 0;
    const timeout: CurlResult = { code: 28, stdout: "", stderr: "timeout" };
    await expect(
      curlJson(
        { runner: () => (n++, timeout), sleep: async () => {} },
        { method: "POST", url: "x", retry: "before-send" },
      ),
    ).rejects.toBeInstanceOf(TransportError);
    expect(n).toBe(1);
    n = 0;
    const r = await curlJson(
      { runner: () => (++n < 2 ? reset : http(201, {})), sleep: async () => {} },
      { method: "POST", url: "x", retry: "before-send" },
    );
    expect(r.status).toBe(201);
  });

  it("reads the final status past an interim 100 Continue", () => {
    expect(
      splitStatus('HTTP/1.1 100 Continue\r\n\r\nHTTP/2 201 Created\r\na: b\r\n\r\n{"ok":1}'),
    ).toEqual({ status: 201, text: '{"ok":1}' });
    expect(splitStatus("")).toBeNull();
  });

  it("never puts the token in the argument list", () => {
    const { args, stdin } = buildCurlCall({ method: "GET", url: "u", token: "SECRET" });
    expect(args.join(" ")).not.toContain("SECRET");
    expect(stdin).toContain("SECRET");
  });
});

describe("--status is read-only (R5)", () => {
  it("sends only GETs and prints commits and secret names", async () => {
    const h = harness();
    expect(await h.exec(["--worker", WORKER, "--status"])).toBe(0);
    expect(h.calls.every((c) => c.method === "GET")).toBe(true);
    const text = h.out.join("\n");
    expect(text).toContain("d-current");
    expect(text).toContain("d-previous");
    expect(text).toContain("ccc3333");
    expect(text).toContain("aaa1111");
    expect(text).toContain("2 secrets: A, B");
    h.assertNoLeak();
  });
});

describe("--rollback (R6)", () => {
  it("picks the previous DEPLOYMENT's version, not the second-newest version", () => {
    const parsed: Deployment[] = DEPLOYMENTS.map((d) => ({
      id: d.id,
      createdOn: d.created_on,
      versions: d.versions.map((v) => ({ versionId: v.version_id, percentage: v.percentage })),
    }));
    const c = chooseRollbackTarget(parsed);
    expect(c.ok && c.targetVersionId).toBe("v1");
  });

  it("makes exactly one POST deploying v1 at 100% with the rollback message", async () => {
    const h = harness();
    expect(await h.exec(["--worker", WORKER, "--rollback"])).toBe(0);
    expect(h.posts()).toHaveLength(1);
    expect(h.posts()[0].body).toEqual({
      strategy: "percentage",
      versions: [{ version_id: "v1", percentage: 100 }],
      annotations: { "workers/message": ROLLBACK_MESSAGE },
    });
    h.assertNoLeak();
  });

  it("refuses with no previous deployment", async () => {
    const h = harness({ deployments: () => [DEPLOYMENTS[0]] });
    expect(await h.exec(["--worker", WORKER, "--rollback"])).not.toBe(0);
    expect(h.posts()).toHaveLength(0);
  });

  it("refuses a previous deployment split across two versions", async () => {
    const h = harness({
      deployments: () => [
        DEPLOYMENTS[0],
        dep("d-split", "2026-12-29T09:00:00Z", [
          ["v1", 50],
          ["v2", 50],
        ]),
      ],
    });
    expect(await h.exec(["--worker", WORKER, "--rollback"])).not.toBe(0);
    expect(h.posts()).toHaveLength(0);
  });

  it("refuses when the previous deployment serves the same commit", async () => {
    const h = harness({
      versions: { ...VERSIONS, v1: version("v1", 1, "ccc3333") },
    });
    expect(await h.exec(["--worker", WORKER, "--rollback"])).not.toBe(0);
    expect(h.posts()).toHaveLength(0);
  });

  it("after a lost POST, re-reads the deployments and accepts it only if it landed", async () => {
    let landed = false;
    const h = harness({
      post: () => {
        landed = true;
        return { code: 52, stdout: "", stderr: "empty reply" };
      },
      deployments: () =>
        landed
          ? [dep("d-new", "2026-12-29T14:00:00Z", [["v1", 100]]), ...DEPLOYMENTS]
          : DEPLOYMENTS,
    });
    expect(await h.exec(["--worker", WORKER, "--rollback"])).toBe(0);
    expect(h.posts()).toHaveLength(1);
  });
});

describe("--forward (R7)", () => {
  it("refuses a version that isn't the Worker's, with no POST", async () => {
    const h = harness();
    expect(await h.exec(["--worker", WORKER, "--forward", "v-foreign"])).not.toBe(0);
    expect(h.posts()).toHaveLength(0);
  });

  it("makes exactly one POST with the forward message", async () => {
    const h = harness({ health: () => http(200, { commit: "ccc3333", db: { ok: true } }) });
    expect(await h.exec(["--worker", WORKER, "--forward", "v3"])).toBe(0);
    expect(h.posts()).toHaveLength(1);
    expect(h.posts()[0].body).toMatchObject({
      versions: [{ version_id: "v3", percentage: 100 }],
      annotations: { "workers/message": FORWARD_MESSAGE },
    });
  });
});

describe("health confirmation (R8)", () => {
  it("polls until the target commit with db.ok, then prints both times", async () => {
    const h = harness({
      health: (n) =>
        n < 3
          ? http(200, { commit: "ccc3333", db: { ok: true } })
          : http(200, { commit: "aaa1111", db: { ok: true } }),
    });
    expect(await h.exec(["--worker", WORKER, "--rollback"])).toBe(0);
    const text = h.out.join("\n");
    expect(text).toMatch(/Deployment created after [\d.]+s/);
    expect(text).toMatch(/Health confirmed commit aaa1111 with db\.ok true after [\d.]+s/);
  });

  it("does not accept the right commit while db.ok is false", async () => {
    const h = harness({
      health: (n) => http(200, { commit: "aaa1111", db: { ok: n >= 2 } }),
    });
    expect(await h.exec(["--worker", WORKER, "--rollback"])).toBe(0);
    expect(h.calls.filter((c) => c.url === HEALTH)).toHaveLength(2);
  });

  it("times out after 15 minutes with the 'deployment made' message", async () => {
    const h = harness({ health: () => http(200, { commit: "ccc3333", db: { ok: true } }) });
    expect(await h.exec(["--worker", WORKER, "--rollback"])).not.toBe(0);
    expect(h.err.join("\n")).toContain("The deployment was made, but health never confirmed");
    expect(HEALTH_TIMEOUT_MS).toBe(15 * 60_000);
  });
});
