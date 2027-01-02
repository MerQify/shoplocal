import { describe, expect, it } from "vitest";
import {
  CSV_COLUMNS,
  PUSH_HOSTS,
  PUSH_PATH,
  RefusedError,
  neon,
  run,
  toSnapshot,
  type Deps,
} from "@/scripts/neon-usage-report";

/**
 * #1975 R1-R8 — the owner's daily Neon usage collector, against doubles for the key files, curl, the
 * clock and the file system. Nothing here reaches Neon or the platform.
 */

const STAGING_KEY = "napi_stagingkeyvalue1234567890";
const AFC_KEY = "napi_afckeyvalue0987654321abcd";
const PROD_KEY = "napi_productionkey1111222233334444";
const INGEST_TOKEN = "ingest-token-abcdef123456";

type Call = { url: string; method: string; stdin: string; body: string | null };

function response(status: number, body: unknown): { code: number; stdout: string; stderr: string } {
  return { code: 0, stdout: `HTTP/1.1 ${status} X\r\n\r\n${JSON.stringify(body)}`, stderr: "" };
}

function neonProject(name: string) {
  return {
    project: {
      name,
      consumption_period_start: "2027-01-01T00:00:00Z",
      compute_time_seconds: 4350,
      active_time_seconds: 15888,
    },
  };
}

function harness(opts: {
  files?: Record<string, Record<string, string>>;
  fail?: (url: string) => { code: number; stdout: string; stderr: string } | null;
  pushStatus?: number;
}) {
  const files = opts.files ?? {
    "secrets/neon-staging.vars": {
      NEON_API_KEY_SHOPLOCAL_STAGING: STAGING_KEY,
      NEON_API_KEY_AFC_STAGING: AFC_KEY,
      NEON_USAGE_INGEST_TOKEN_STAGING: INGEST_TOKEN,
    },
    "secrets/neon-production.vars": {
      NEON_API_KEY_SHOPLOCAL_PRODUCTION: PROD_KEY,
      NEON_PROJECT_ID_SHOPLOCAL_PRODUCTION: "young-glitter-1",
    },
  };
  const opened: string[] = [];
  const calls: Call[] = [];
  const lines: string[] = [];
  const written = new Map<string, string>();
  const deps: Deps = {
    runner: (args, stdin) => {
      const url = args[args.length - 1];
      const method = args[args.indexOf("-X") + 1];
      const dataAt = args.indexOf("--data-raw");
      calls.push({ url, method, stdin, body: dataAt >= 0 ? args[dataAt + 1] : null });
      const failed = opts.fail?.(url);
      if (failed) return failed;
      if (url.endsWith(PUSH_PATH))
        return response(opts.pushStatus ?? 200, { written: 2, skipped: 0 });
      if (url.endsWith("/endpoints"))
        return response(200, {
          endpoints: [
            {
              autoscaling_limit_min_cu: 0.25,
              autoscaling_limit_max_cu: 8,
              suspend_timeout_seconds: 0,
            },
            {
              autoscaling_limit_min_cu: 0.5,
              autoscaling_limit_max_cu: 2,
              suspend_timeout_seconds: 300,
            },
          ],
        });
      return response(
        200,
        neonProject(url.includes("damp-butterfly") ? "AFC Staging" : "Shoplocal Staging"),
      );
    },
    sleep: async () => {},
    readVars: (path) => {
      const p = path.replace(/\\/g, "/");
      opened.push(p);
      return files[p] ?? null;
    },
    now: () => new Date("2027-01-02T08:00:00.000Z"),
    out: (line) => lines.push(line),
    appendFile: (path, text) => written.set(path, (written.get(path) ?? "") + text),
    writeFile: (path, text) => written.set(path, text),
    exists: (path) => written.has(path),
    mkdir: () => {},
  };
  const file = (name: string) =>
    [...written.entries()].find(([p]) => p.replace(/\\/g, "/").endsWith(name))?.[1] ?? "";
  return {
    deps,
    opened,
    calls,
    lines,
    file,
    everything: () => [...lines, ...written.values(), ...calls.map((c) => c.body ?? "")].join("\n"),
  };
}

const OUT = ["--out", "out"];

describe("arguments and help (R1)", () => {
  it("--help exits 0 and names the key files and both push hosts", async () => {
    const h = harness({});
    expect(await run(["--help"], h.deps)).toBe(0);
    const text = h.lines.join("\n");
    expect(text).toContain("neon-staging.vars");
    expect(text).toContain("--include-production");
    expect(text).toContain(PUSH_HOSTS.staging);
    expect(text).toContain(PUSH_HOSTS.production);
  });

  it("refuses an unknown argument, an unknown target, and --push production without --include-production", async () => {
    const h = harness({});
    expect(await run(["--url", "https://evil.test"], h.deps)).toBe(2);
    expect(await run(["--push", "elsewhere"], h.deps)).toBe(2);
    expect(await run(["--push", "production"], h.deps)).toBe(2);
    expect(h.calls).toEqual([]);
  });
});

describe("which keys it reads (R2)", () => {
  it("without --include-production, the production key file is never opened", async () => {
    const h = harness({});
    expect(await run(OUT, h.deps)).toBe(0);
    expect(h.opened.some((p) => p.includes("neon-production.vars"))).toBe(false);
    expect(h.calls.some((c) => c.url.includes("young-glitter"))).toBe(false);
  });

  it("with --include-production it reads the production file too, and --secrets-dir moves both", async () => {
    const h = harness({
      files: {
        "elsewhere/neon-staging.vars": { NEON_API_KEY_SHOPLOCAL_STAGING: STAGING_KEY },
        "elsewhere/neon-production.vars": {
          NEON_API_KEY_SHOPLOCAL_PRODUCTION: PROD_KEY,
          NEON_PROJECT_ID_SHOPLOCAL_PRODUCTION: "young-glitter-1",
        },
      },
    });
    expect(await run(["--include-production", "--secrets-dir", "elsewhere", ...OUT], h.deps)).toBe(
      0,
    );
    expect(h.opened).toEqual(["elsewhere/neon-staging.vars", "elsewhere/neon-production.vars"]);
    expect(h.calls.some((c) => c.url.endsWith("/projects/young-glitter-1"))).toBe(true);
  });
});

describe("which projects (R3)", () => {
  it("pairs a key with its id, defaults the two staging ids, and skips a key with no id", async () => {
    const h = harness({
      files: {
        "secrets/neon-staging.vars": {
          NEON_API_KEY_SHOPLOCAL_STAGING: STAGING_KEY, // default id
          NEON_API_KEY_IMAGE_HUB: AFC_KEY, // no id: skipped
          NEON_API_KEY_REFERENCE: PROD_KEY,
          NEON_PROJECT_ID_REFERENCE: "quiet-lake-42", // paired
        },
      },
    });
    expect(await run(OUT, h.deps)).toBe(0);
    const projects = h.calls
      .filter((c) => !c.url.endsWith("/endpoints"))
      .map((c) => c.url.split("/").pop());
    expect(projects).toEqual(["bitter-rice-10528239", "quiet-lake-42"]);
    expect(h.lines).toContain("skipped a key: NEON_PROJECT_ID_IMAGE_HUB is not set beside it");
  });
});

describe("GET only to Neon (R4)", () => {
  it.each([
    ["POST", "/projects/bitter-rice-10528239"],
    ["DELETE", "/projects/bitter-rice-10528239"],
    ["GET", "/projects/bitter-rice-10528239/branches"],
    ["GET", "/projects"],
  ] as const)("refuses %s %s before curl runs", async (method, path) => {
    const h = harness({});
    await expect(neon(h.deps, STAGING_KEY, method, path)).rejects.toBeInstanceOf(RefusedError);
    expect(h.calls).toEqual([]);
  });

  it("sends the key through stdin, never in the arguments", async () => {
    const h = harness({});
    await run(OUT, h.deps);
    const neonCalls = h.calls.filter((c) => c.url.startsWith("https://console.neon.tech/"));
    expect(neonCalls.length).toBe(4);
    for (const c of neonCalls) {
      expect(c.method).toBe("GET");
      expect(c.stdin).toMatch(/Authorization: Bearer napi_/);
    }
  });
});

describe("what a snapshot holds (R5)", () => {
  it("maps Neon's project and endpoints to one snapshot, in milli-CU", () => {
    const s = toSnapshot(
      "bitter-rice-10528239",
      neonProject("Shoplocal Staging").project,
      [
        { autoscaling_limit_min_cu: 0.25, autoscaling_limit_max_cu: 8, suspend_timeout_seconds: 0 },
        {
          autoscaling_limit_min_cu: 0.5,
          autoscaling_limit_max_cu: 2,
          suspend_timeout_seconds: 300,
        },
      ],
      new Date("2027-01-02T08:00:00Z"),
    );
    expect(s).toEqual({
      snapshotAt: "2027-01-02T08:00:00.000Z",
      name: "Shoplocal Staging",
      projectId: "bitter-rice-10528239",
      periodStart: "2027-01-01T00:00:00.000Z",
      computeCuSeconds: 4350,
      activeSeconds: 15888,
      endpointCount: 2,
      minCuMilli: 250,
      maxCuMilli: 8000,
      suspendTimeoutSeconds: 300,
    });
  });
});

describe("pushing and the local backup (R6)", () => {
  it("POSTs every snapshot to the fixed staging host with the x-job-token header", async () => {
    const h = harness({});
    expect(await run(["--push", "staging", ...OUT], h.deps)).toBe(0);
    const push = h.calls.find((c) => c.url.endsWith(PUSH_PATH))!;
    expect(push.url).toBe(`https://${PUSH_HOSTS.staging}${PUSH_PATH}`);
    expect(push.method).toBe("POST");
    expect(push.stdin).toBe(`header = "x-job-token: ${INGEST_TOKEN}"\n`);
    const body = JSON.parse(push.body!);
    expect(Object.keys(body)).toEqual(["snapshots"]);
    expect(body.snapshots).toHaveLength(2);
    expect(push.body).not.toContain("napi_");
    expect(h.lines.at(-1)).toBe(`pushed to ${PUSH_HOSTS.staging}: written 2, skipped 0`);
  });

  it("writes the CSV header once, appends rows, and saves the push body", async () => {
    const h = harness({});
    await run(OUT, h.deps);
    await run(OUT, h.deps);
    const csv = h.file("usage.csv").trimEnd().split("\n");
    expect(csv[0]).toBe(CSV_COLUMNS.join(","));
    expect(csv.length).toBe(5); // one header, 2 projects x 2 runs
    expect(csv.filter((l) => l === csv[0])).toHaveLength(1);
    expect(JSON.parse(h.file("last-push.json")).snapshots).toHaveLength(2);
  });

  it("a failed push exits 1, after the CSV is written", async () => {
    const h = harness({ pushStatus: 500 });
    expect(await run(["--push", "staging", ...OUT], h.deps)).toBe(1);
    expect(h.file("usage.csv")).toContain("bitter-rice-10528239");
    expect(h.lines.at(-1)).toMatch(/^push to staging failed \(HTTP 500\)/);
  });

  it("without the ingest token, it records but refuses to push", async () => {
    const h = harness({
      files: { "secrets/neon-staging.vars": { NEON_API_KEY_SHOPLOCAL_STAGING: STAGING_KEY } },
    });
    expect(await run(["--push", "staging", ...OUT], h.deps)).toBe(1);
    expect(h.calls.some((c) => c.url.endsWith(PUSH_PATH))).toBe(false);
  });
});

describe("secrets never printed (R7)", () => {
  it("an error body carrying a key and the token shows neither anywhere", async () => {
    const h = harness({
      fail: (url) =>
        url.includes("bitter-rice")
          ? response(401, { message: `bad key ${STAGING_KEY} and ${INGEST_TOKEN}` })
          : null,
      pushStatus: 500,
    });
    await run(["--push", "staging", ...OUT], h.deps);
    const all = h.everything();
    for (const secret of [STAGING_KEY, AFC_KEY, INGEST_TOKEN]) {
      for (let i = 0; i + 8 <= secret.length; i += 4)
        expect(all).not.toContain(secret.slice(i, i + 8));
    }
    expect(h.lines.some((l) => l.startsWith("could not read NEON_API_KEY_SHOPLOCAL_STAGING"))).toBe(
      true,
    );
  });
});

describe("failure handling (R8)", () => {
  it("one project failing (HTTP 500) leaves the other recorded, exit 0", async () => {
    const h = harness({
      fail: (url) => (url.includes("damp-butterfly") ? response(500, {}) : null),
    });
    expect(await run(OUT, h.deps)).toBe(0);
    expect(h.file("usage.csv")).toContain("bitter-rice-10528239");
    expect(h.file("usage.csv")).not.toContain("damp-butterfly-04422747");
    expect(h.lines.some((l) => l.startsWith("could not read NEON_API_KEY_AFC_STAGING"))).toBe(true);
  });

  it("a transport failure counts the same way", async () => {
    const h = harness({
      fail: (url) =>
        url.includes("damp-butterfly") ? { code: 7, stdout: "", stderr: "refused" } : null,
    });
    expect(await run(OUT, h.deps)).toBe(0);
    expect(h.lines.some((l) => l.includes("could not read NEON_API_KEY_AFC_STAGING"))).toBe(true);
  });

  it("every project failing exits 1 and pushes nothing", async () => {
    const h = harness({
      fail: (url) => (url.includes("console.neon.tech") ? response(500, {}) : null),
    });
    expect(await run(["--push", "staging", ...OUT], h.deps)).toBe(1);
    expect(h.calls.some((c) => c.url.endsWith(PUSH_PATH))).toBe(false);
    expect(h.file("usage.csv")).toBe("");
  });
});
