import { describe, expect, it } from "vitest";
import {
  buildReport,
  classify,
  indexServerEvents,
  ratio,
  runBurst,
  STAGING_HOSTS,
  type ClientOutcome,
} from "../scripts/cart-burst";
import type { LogEvent } from "../scripts/query-worker-logs";

/** #246 — the #236 burst's safety rail and its join arithmetic. No network. */

const base = [
  "--env-file",
  "env.vars",
  "--product-path",
  "/products/x",
  "--product-id",
  "p",
  "--action-id",
  "a",
];

function client(
  tag: string,
  ok: boolean,
  phase: ClientOutcome["phase"] = "r1",
  ms = 100,
): ClientOutcome {
  return { tag, phase, ok, status: ok ? 200 : null, error: ok ? null : "ECONNRESET", ms };
}
function server(tag: string, outcome = "ok", status: number | null = 200): LogEvent {
  return {
    timestamp: 0,
    service: "aheed-store-staging",
    outcome,
    status,
    type: "cf-worker-event",
    url: `https://aheed-staging.merqify.com/products/x?burst=${tag}`,
  };
}

describe("host refusal (R10, R12)", () => {
  it.each([
    "https://www.aheedfoodcentre.co.uk",
    "https://aheed.merqify.com",
    "http://aheed-staging.merqify.com",
  ])("refuses %s with exit 2 and zero requests", async (url) => {
    let requests = 0;
    const code = await runBurst(["--base-url", url, ...base], {
      fetch: async () => {
        requests++;
        return new Response("");
      },
      runner: () => {
        requests++;
        return { code: 0, stdout: "", stderr: "" };
      },
      io: {
        out: () => {},
        err: () => {},
        readFile: () => "CLOUDFLARE_OBSERVABILITY_TOKEN=t\nCLOUDFLARE_ACCOUNT_ID=a\n",
      },
    });
    expect(code).toBe(2);
    expect(requests).toBe(0);
  });

  it("accepts each of the three staging hosts (gets past the host check)", async () => {
    expect([...STAGING_HOSTS].sort()).toEqual([
      "aheed-staging.merqify.com",
      "srimart-staging.merqify.com",
      "staging.aheedfoodcentre.co.uk",
    ]);
    for (const host of STAGING_HOSTS) {
      const err: string[] = [];
      // No env file → fails at credentials (exit 2), which is AFTER the host check.
      const code = await runBurst(["--base-url", `https://${host}`, ...base], {
        io: { out: () => {}, err: (l) => err.push(l), readFile: () => null },
      });
      expect(code).toBe(2);
      expect(err.join("\n")).not.toContain("refused");
      expect(err.join("\n")).toContain("does not exist");
    }
  });

  it("refuses a --product-path that Git Bash rewrote", async () => {
    const err: string[] = [];
    const argv = ["--base-url", "https://aheed-staging.merqify.com", ...base];
    argv[argv.indexOf("/products/x")] = "C:/Program Files/Git/products/x";
    expect(await runBurst(argv, { io: { out: () => {}, err: (l) => err.push(l) } })).toBe(2);
    expect(err.join("\n")).toContain("MSYS_NO_PATHCONV");
  });
});

describe("classify (R11)", () => {
  it("puts each fixture in exactly its class", () => {
    expect(classify(client("a", true), server("a"))).toBe("OK");
    expect(classify(client("b", false), server("b"))).toBe("CLIENT_FAILED_SERVER_OK");
    expect(classify(client("c", false), server("c", "exception", null))).toBe(
      "CLIENT_FAILED_SERVER_ERROR",
    );
    expect(classify(client("d", false), server("d", "ok", 503))).toBe("CLIENT_FAILED_SERVER_ERROR");
    expect(classify(client("e", false), undefined)).toBe("CLIENT_FAILED_NO_RECORD");
    expect(classify(client("f", true), undefined)).toBe("CLIENT_OK_NO_RECORD");
  });

  it("indexes only invocation records, by burst tag", () => {
    const log: LogEvent = { ...server("a"), type: "cf-worker-log" };
    const idx = indexServerEvents([log, server("a", "exception"), server("b")]);
    expect(idx.get("a")?.outcome).toBe("exception");
    expect(idx.size).toBe(2);
  });
});

describe("report arithmetic (R11, R12)", () => {
  it("computes control rate, per-run classes and completeness", () => {
    const outcomes = [
      client("c1", true, "control"),
      client("c2", false, "control"),
      client("r1-1", true, "r1", 100),
      client("r1-2", true, "r1", 300),
      client("r1-3", false, "r1"),
    ];
    const idx = indexServerEvents([server("c1"), server("r1-1")]);
    const lines = buildReport(outcomes, idx, false, 1).lines;
    expect(lines).toContain("control failure rate: 1/2 (50%)");
    expect(lines.find((l) => l.startsWith("  r1 "))).toBe("  r1  3  1  1  0  0  1  1  100  300");
    expect(lines).toContain("log completeness: 2/3 (66.7%)");
    expect(lines.some((l) => l.startsWith("TRUNCATED:"))).toBe(false);
  });

  it("reports n/a, not a division by zero, when nothing succeeded", () => {
    expect(ratio(0, 0)).toBe("n/a");
    const lines = buildReport([client("r1-1", false)], new Map(), false, 1).lines;
    expect(lines).toContain("log completeness: n/a");
    expect(lines).toContain("control failure rate: n/a");
    expect(lines.find((l) => l.startsWith("  r1 "))).toContain("n/a  n/a");
  });

  it("marks completeness unreliable when the log fetch was truncated", () => {
    const lines = buildReport(
      [client("r1-1", true)],
      indexServerEvents([server("r1-1")]),
      true,
      1,
    ).lines;
    expect(lines.some((l) => l.includes("UNRELIABLE"))).toBe(true);
    expect(lines.some((l) => l.startsWith("TRUNCATED:"))).toBe(true);
  });
});
