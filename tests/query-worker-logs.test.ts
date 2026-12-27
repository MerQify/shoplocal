import { describe, expect, it } from "vitest";
import {
  buildQueryBody,
  MAX_ATTEMPTS,
  parseArgs,
  parseDuration,
  run,
  type CurlResult,
  type CurlRunner,
  type Io,
} from "../scripts/query-worker-logs";

/**
 * #246 — the read-only Workers Logs script, driven through `run()` with a fake curl runner.
 * Nothing here touches the network. Every case also asserts the fake token never reaches curl's
 * argv or the script's output (R3, R4).
 */

const TOKEN = "tok_FAKE_9f8e7d6c5b4a";
const ENV_FILE = `CLOUDFLARE_OBSERVABILITY_TOKEN="${TOKEN}"\nCLOUDFLARE_ACCOUNT_ID=acct123\n`;
const NOW = Date.UTC(2026, 11, 26, 18, 0, 0);

type Call = { args: string[]; stdin: string };

function harness(
  responses: Array<CurlResult | ((call: Call) => CurlResult)>,
  files: Record<string, string> = { "env.vars": ENV_FILE },
) {
  const calls: Call[] = [];
  const out: string[] = [];
  const err: string[] = [];
  let clock = NOW;
  const runner: CurlRunner = (args, stdin) => {
    const call = { args, stdin };
    calls.push(call);
    const next = responses[Math.min(calls.length - 1, responses.length - 1)];
    return typeof next === "function" ? next(call) : next;
  };
  const io: Partial<Io> = {
    out: (l) => out.push(l),
    err: (l) => err.push(l),
    sleep: async (ms) => {
      clock += ms;
    },
    now: () => clock,
    readFile: (p) => files[p] ?? null,
    marker: () => "MARKERabcdef123456",
  };
  return {
    calls,
    out,
    err,
    exec: (argv: string[]) => run(argv, { runner, io }),
    /** R3 + R4: the token is on stdin only, and nowhere in argv or output. */
    assertNoLeak() {
      for (const c of calls) expect(c.args.join(" ")).not.toContain(TOKEN);
      expect(out.join("\n")).not.toContain(TOKEN);
      expect(err.join("\n")).not.toContain(TOKEN);
    },
  };
}

const ok = (result: unknown): CurlResult => ({
  code: 0,
  stdout: JSON.stringify({ success: true, errors: [], result }),
  stderr: "",
});
const reset: CurlResult = {
  code: 35,
  stdout: "",
  stderr: "curl: (35) Recv failure: Connection was reset",
};
const events = (n: number, url = "https://aheed-staging.merqify.com/api/health") => ({
  events: {
    events: Array.from({ length: n }, (_, i) => ({
      timestamp: NOW - i * 1000,
      $metadata: { service: "aheed-store-staging", type: "cf-worker-event" },
      $workers: { outcome: "ok", event: { request: { url }, response: { status: 200 } } },
    })),
  },
});

describe("parseArgs / parseDuration", () => {
  it("recognises each mode and its defaults", () => {
    expect(parseArgs(["--help"])).toEqual({ mode: "help" });
    expect(parseArgs(["--env-file", "e", "--service", "s"])).toMatchObject({
      mode: "query",
      sinceMs: 15 * 60_000,
      limit: 100,
    });
    expect(parseArgs(["--env-file", "e", "--service", "s", "--probe", "https://x/"])).toMatchObject(
      { mode: "probe", timeoutS: 180 },
    );
    expect(parseArgs(["--env-file", "e", "--settings", "a", "b"])).toEqual({
      mode: "settings",
      envFile: "e",
      names: ["a", "b"],
    });
    expect(parseDuration("2h")).toBe(7_200_000);
    expect(parseDuration("soon")).toBeNull();
  });

  it("exits 2 for an unknown mode flag or a malformed value, without calling curl", async () => {
    for (const argv of [
      ["--env-file", "env.vars", "--tail", "x"],
      ["--env-file", "env.vars", "--service", "s", "--since", "soon"],
    ]) {
      const h = harness([ok({})]);
      expect(await h.exec(argv)).toBe(2);
      expect(h.calls).toHaveLength(0);
    }
  });
});

describe("credentials come from --env-file only (R2)", () => {
  it.each([
    ["no --env-file", ["--service", "s"], "--env-file"],
    ["a missing file", ["--env-file", "nope.vars", "--service", "s"], "does not exist"],
    [
      "no token",
      ["--env-file", "acct-only.vars", "--service", "s"],
      "CLOUDFLARE_OBSERVABILITY_TOKEN",
    ],
    [
      "an empty account",
      ["--env-file", "empty-acct.vars", "--service", "s"],
      "CLOUDFLARE_ACCOUNT_ID",
    ],
  ])("%s → exit 2, names it, and starts no curl", async (_label, argv, named) => {
    const h = harness([ok({})], {
      "acct-only.vars": "CLOUDFLARE_ACCOUNT_ID=acct123\n",
      "empty-acct.vars": `CLOUDFLARE_OBSERVABILITY_TOKEN=${TOKEN}\nCLOUDFLARE_ACCOUNT_ID=\n`,
    });
    expect(await h.exec(argv as string[])).toBe(2);
    expect(h.err.join("\n")).toContain(named);
    expect(h.calls).toHaveLength(0);
    h.assertNoLeak();
  });

  it("ignores a token in process.env", async () => {
    process.env.CLOUDFLARE_OBSERVABILITY_TOKEN = "from-process-env";
    try {
      const h = harness([ok({})], { "acct-only.vars": "CLOUDFLARE_ACCOUNT_ID=acct123\n" });
      expect(await h.exec(["--env-file", "acct-only.vars", "--service", "s"])).toBe(2);
      expect(h.calls).toHaveLength(0);
    } finally {
      delete process.env.CLOUDFLARE_OBSERVABILITY_TOKEN;
    }
  });
});

describe("transport (R3)", () => {
  it("puts the token on stdin via -K -, never in argv", async () => {
    const h = harness([ok(events(1))]);
    expect(await h.exec(["--env-file", "env.vars", "--service", "aheed-store-staging"])).toBe(0);
    expect(h.calls[0].args).toContain("-K");
    expect(h.calls[0].stdin).toContain(`Authorization: Bearer ${TOKEN}`);
    h.assertNoLeak();
  });

  it("retries 2 transport failures then succeeds (3 calls, exit 0)", async () => {
    const h = harness([reset, { code: 0, stdout: "", stderr: "" }, ok(events(1))]);
    expect(await h.exec(["--env-file", "env.vars", "--service", "s"])).toBe(0);
    expect(h.calls).toHaveLength(MAX_ATTEMPTS);
    h.assertNoLeak();
  });

  it("gives up after 3 transport failures with exit 1, naming the curl code", async () => {
    const h = harness([reset]);
    expect(await h.exec(["--env-file", "env.vars", "--service", "s"])).toBe(1);
    expect(h.calls).toHaveLength(MAX_ATTEMPTS);
    expect(h.err.join("\n")).toContain("exit code 35");
    h.assertNoLeak();
  });

  it("does not retry success:false, and prints Cloudflare's messages (exit 1)", async () => {
    const h = harness([
      {
        code: 0,
        stdout: JSON.stringify({ success: false, errors: [{ message: "Forbidden" }] }),
        stderr: "",
      },
    ]);
    expect(await h.exec(["--env-file", "env.vars", "--service", "s"])).toBe(1);
    expect(h.calls).toHaveLength(1);
    expect(h.err.join("\n")).toContain("Forbidden");
    h.assertNoLeak();
  });
});

describe("query mode (R5)", () => {
  it("sends the service filter and the URL filter for --contains", () => {
    const body = buildQueryBody("aheed-store-staging", 1, 2, 50, "logprobe=");
    expect(body).toMatchObject({ view: "events", limit: 50, timeframe: { from: 1, to: 2 } });
    expect(body.parameters.filters).toEqual([
      { key: "$metadata.service", operation: "eq", type: "string", value: "aheed-store-staging" },
      {
        key: "$workers.event.request.url",
        operation: "includes",
        type: "string",
        value: "logprobe=",
      },
    ]);
  });

  it("prints event lines, an events: count, and TRUNCATED when the limit is hit", async () => {
    const h = harness([ok(events(3))]);
    expect(
      await h.exec(["--env-file", "env.vars", "--service", "aheed-store-staging", "--limit", "3"]),
    ).toBe(0);
    expect(h.out.filter((l) => l.includes("aheed-store-staging  ok  200"))).toHaveLength(3);
    expect(h.out).toContain("events: 3");
    expect(h.out.some((l) => l.startsWith("TRUNCATED:"))).toBe(true);
    const body = JSON.parse(h.calls[0].args[h.calls[0].args.indexOf("--data-raw") + 1]);
    expect(body.timeframe).toEqual({ from: NOW - 15 * 60_000, to: NOW });
    h.assertNoLeak();
  });

  it("exits 0 with events: 0 and no TRUNCATED line on an empty window", async () => {
    const h = harness([ok(events(0))]);
    expect(await h.exec(["--env-file", "env.vars", "--service", "s"])).toBe(0);
    expect(h.out).toEqual(["events: 0"]);
  });
});

describe("probe mode (R6)", () => {
  it("finds the marker and exits 0", async () => {
    const h = harness([
      { code: 0, stdout: '{"status":"ok"}', stderr: "" },
      ok(events(1, "https://aheed-staging.merqify.com/api/health?logprobe=MARKERabcdef123456")),
    ]);
    expect(
      await h.exec([
        "--env-file",
        "env.vars",
        "--service",
        "aheed-store-staging",
        "--probe",
        "https://aheed-staging.merqify.com/api/health",
      ]),
    ).toBe(0);
    expect(h.calls[0].args.at(-1)).toBe(
      "https://aheed-staging.merqify.com/api/health?logprobe=MARKERabcdef123456",
    );
    expect(h.calls[0].args).not.toContain("-K");
    expect(h.out.some((l) => l.startsWith("found after "))).toBe(true);
    h.assertNoLeak();
  });

  it("joins the marker with & when the URL already has a query", async () => {
    const h = harness([
      { code: 0, stdout: "x", stderr: "" },
      ok(events(1, "https://x/?a=1&logprobe=MARKERabcdef123456")),
    ]);
    await h.exec(["--env-file", "env.vars", "--service", "s", "--probe", "https://x/?a=1"]);
    expect(h.calls[0].args.at(-1)).toBe("https://x/?a=1&logprobe=MARKERabcdef123456");
  });

  it("reports not found after the timeout (exit 1)", async () => {
    const h = harness([{ code: 0, stdout: "x", stderr: "" }, ok(events(0))]);
    expect(
      await h.exec([
        "--env-file",
        "env.vars",
        "--service",
        "s",
        "--probe",
        "https://x/",
        "--timeout",
        "45",
      ]),
    ).toBe(1);
    expect(h.err).toContain("not found after 45s");
    h.assertNoLeak();
  });

  it("says the probe was never delivered when the GET fails at transport level", async () => {
    const h = harness([reset]);
    expect(
      await h.exec(["--env-file", "env.vars", "--service", "s", "--probe", "https://x/"]),
    ).toBe(1);
    expect(h.err.join("\n")).toContain("never delivered");
    expect(h.calls).toHaveLength(MAX_ATTEMPTS);
  });
});

describe("settings mode (R7)", () => {
  const persisted = {
    observability: {
      enabled: true,
      head_sampling_rate: 1,
      logs: { enabled: true, persist: true, head_sampling_rate: 1 },
    },
  };

  it("exits 0 when every Worker keeps logs", async () => {
    const h = harness([ok(persisted)]);
    expect(await h.exec(["--env-file", "env.vars", "--settings", "a", "b"])).toBe(0);
    expect(h.out).toHaveLength(2);
    h.assertNoLeak();
  });

  it("prints observability: none and exits 1 naming each failing Worker", async () => {
    let n = 0;
    const h = harness([
      () =>
        n++ === 0
          ? ok({ observability: null })
          : ok({ observability: { enabled: true, logs: { enabled: true, persist: false } } }),
    ]);
    expect(await h.exec(["--env-file", "env.vars", "--settings", "sched", "mail"])).toBe(1);
    expect(h.out[0]).toBe("sched: observability: none");
    expect(h.err.join("\n")).toContain("sched, mail");
    h.assertNoLeak();
  });
});
