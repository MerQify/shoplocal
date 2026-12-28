import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import scheduler, { DB_RETRY_DELAY_MS } from "../workers/scheduler/src/index";
import {
  ALERT_CHECK_SINCE_KEY,
  ALERT_REPEAT_MS,
  alertKey,
  decideAlerts,
  findingsObservations,
  nextProbeFailures,
  parseFindings,
  parseProbeUrls,
  parseStoredAlert,
  probeFailuresKey,
  type AlertContext,
  type EventObservation,
  type StateObservation,
} from "../workers/scheduler/src/alerts";
import { DAILY_CRON, ERROR_RATE_PATH, WARMUP_CRON } from "../workers/scheduler/src/select-jobs";

/**
 * #437 — critical production alerting (`specs/2026-12-28-critical-alerting/`). The decisions are
 * pure (`alerts.ts`), so most of this file needs no doubles; the handler cases below drive the real
 * `scheduled` entry with a `fetch` stub, an in-memory KV and a `send_email` double.
 */

const NOW = new Date("2026-12-28T12:00:00.000Z");
const iso = (msFromNow: number) => new Date(NOW.getTime() + msFromNow).toISOString();
const PROD: AlertContext = { environment: "production", appBaseUrl: "https://aheed.merqify.com" };
const STAGING: AlertContext = {
  environment: "staging",
  appBaseUrl: "https://aheed-staging.merqify.com",
};

function state(breached: boolean, over: Partial<StateObservation> = {}): StateObservation {
  return {
    kind: "state",
    id: "db-down",
    label: "database down",
    where: "aheed.merqify.com",
    breached,
    detail: "detail line",
    link: null,
    ...over,
  };
}

function event(count: number, over: Partial<EventObservation> = {}): EventObservation {
  return {
    kind: "event",
    id: "payment-refused",
    label: "payment refused",
    where: "aheed.merqify.com",
    count,
    detail: `${count} refused`,
    link: "payments",
    ...over,
  };
}

const decide = (obs: StateObservation | EventObservation, stored: unknown = null, ctx = PROD) =>
  decideAlerts({
    now: NOW,
    ctx,
    observations: [obs],
    stored: { [obs.id]: stored as never },
  });

describe("alerts.ts is pure (R10)", () => {
  it("has no fetch call, KV type, timer or clock read", () => {
    const src = readFileSync("workers/scheduler/src/alerts.ts", "utf8");
    expect(src).not.toMatch(/fetch\(|KVNamespace|setTimeout|Date\.now/);
    expect(src).not.toMatch(/^import /m);
  });
});

describe("state conditions (R11)", () => {
  it("first breach: one [ALERT] email, first and last-sent stored", () => {
    const d = decide(state(true));
    expect(d.emails).toHaveLength(1);
    expect(d.emails[0].subject).toBe("[ALERT] database down: aheed.merqify.com");
    expect(d.puts).toEqual([
      { key: alertKey("db-down"), value: JSON.stringify({ firstAt: iso(0), lastSentAt: iso(0) }) },
    ]);
  });

  it("still breached 60 minutes after the last email: one reminder, firstAt kept", () => {
    const stored = { firstAt: iso(-2 * ALERT_REPEAT_MS), lastSentAt: iso(-ALERT_REPEAT_MS) };
    const d = decide(state(true), stored);
    expect(d.emails).toHaveLength(1);
    expect(d.emails[0].text).toContain(`Ongoing since: ${stored.firstAt}`);
    expect(JSON.parse(d.puts[0].value)).toEqual({ firstAt: stored.firstAt, lastSentAt: iso(0) });
  });

  it("still breached 59 minutes after: nothing", () => {
    const stored = { firstAt: iso(-59 * 60_000), lastSentAt: iso(-59 * 60_000) };
    const d = decide(state(true), stored);
    expect(d).toEqual({ emails: [], puts: [], deletes: [], logs: [] });
  });

  it("clear with a stored alert: one [RESOLVED] email with the duration, state deleted", () => {
    const stored = { firstAt: iso(-42 * 60_000), lastSentAt: iso(-42 * 60_000) };
    const d = decide(state(false), stored);
    expect(d.emails).toHaveLength(1);
    expect(d.emails[0].subject).toBe("[RESOLVED] database down: aheed.merqify.com");
    expect(d.emails[0].text).toContain("Cleared after 42 minutes.");
    expect(d.deletes).toEqual([alertKey("db-down")]);
    expect(d.puts).toEqual([]);
  });

  it("clear with no stored alert: nothing", () => {
    expect(decide(state(false))).toEqual({ emails: [], puts: [], deletes: [], logs: [] });
  });
});

describe("event conditions (R12)", () => {
  it("a count with no email in the hour: one [ALERT] with the count", () => {
    const d = decide(event(3));
    expect(d.emails).toHaveLength(1);
    expect(d.emails[0].text).toContain("3 refused");
    expect(d.puts[0].key).toBe(alertKey("payment-refused"));
  });

  it("a count within the hour: no email, one suppression log line", () => {
    const stored = { firstAt: iso(-10 * 60_000), lastSentAt: iso(-10 * 60_000) };
    const d = decide(event(2), stored);
    expect(d.emails).toEqual([]);
    expect(d.logs).toEqual(["alert suppressed: payment-refused count=2 (emailed within the hour)"]);
  });

  it("a count of 0: nothing, and never a resolved email", () => {
    const stored = { firstAt: iso(-10 * 60_000), lastSentAt: iso(-10 * 60_000) };
    expect(decide(event(0), stored)).toEqual({ emails: [], puts: [], deletes: [], logs: [] });
    expect(decide(event(0))).toEqual({ emails: [], puts: [], deletes: [], logs: [] });
  });
});

describe("email content (R13)", () => {
  const findings = {
    checkedAt: iso(0),
    since: iso(-15 * 60_000),
    errorRate: { count: 12, threshold: 10, baselinePer15m: 0.5, breached: true },
    paymentRefused: 1,
    paymentStuck: 1,
    webhookMissed: 1,
    checkoutErrors: 1,
    // Planted: a route that ever returned these must not get them into an email.
    message: "SECRET-MSG",
    orderNumber: "AHE-20261228-XXXXXX",
    email: "shopper@example.com",
  };

  it("subjects carry [STAGING] on staging only", () => {
    expect(decide(state(true), null, STAGING).emails[0].subject).toBe(
      "[ALERT] [STAGING] database down: aheed.merqify.com",
    );
    const stored = { firstAt: iso(-60_000), lastSentAt: iso(-60_000) };
    expect(decide(state(false), stored, STAGING).emails[0].subject).toBe(
      "[RESOLVED] [STAGING] database down: aheed.merqify.com",
    );
  });

  it("links: /staff/errors for error rate and checkout, /staff/payments for payments, none for site/db", () => {
    const parsed = parseFindings(findings);
    expect(parsed).not.toBeNull();
    const obs = findingsObservations("aheed.merqify.com", parsed!);
    const emails = decideAlerts({ now: NOW, ctx: PROD, observations: obs, stored: {} }).emails;
    const byLabel = Object.fromEntries(emails.map((e) => [e.subject.split(":")[0], e.text]));
    expect(byLabel["[ALERT] error rate"]).toContain("https://aheed.merqify.com/staff/errors");
    expect(byLabel["[ALERT] checkout errors"]).toContain("https://aheed.merqify.com/staff/errors");
    for (const k of ["payment refused", "payment stuck", "Stripe webhook missed"]) {
      expect(byLabel[`[ALERT] ${k}`]).toContain("https://aheed.merqify.com/staff/payments");
    }
    expect(decide(state(true)).emails[0].text).not.toContain("/staff/");
  });

  it("no planted message, order number or email address reaches any email", () => {
    const obs = findingsObservations("aheed.merqify.com", parseFindings(findings)!);
    const emails = decideAlerts({ now: NOW, ctx: PROD, observations: obs, stored: {} }).emails;
    expect(emails).toHaveLength(5);
    for (const e of emails) {
      const all = e.subject + e.text;
      expect(all).not.toContain("SECRET-MSG");
      expect(all).not.toContain("AHE-20261228-XXXXXX");
      expect(all).not.toContain("shopper@example.com");
      expect(e.text.length).toBeGreaterThan(0);
    }
  });

  it("a malformed findings body is rejected rather than half-read", () => {
    expect(parseFindings({ ...findings, paymentRefused: "1" })).toBeNull();
    expect(parseFindings(null)).toBeNull();
  });
});

describe("site check counters and probe list (R2, R3)", () => {
  it("two consecutive failures breach; one does not; a pass resets", () => {
    const fail = { ok: false as const, reason: "status 503" };
    expect(nextProbeFailures(0, fail)).toEqual({ failures: 1, breached: false, write: "put" });
    expect(nextProbeFailures(1, fail)).toEqual({ failures: 2, breached: true, write: "put" });
    expect(nextProbeFailures(2, { ok: true })).toEqual({
      failures: 0,
      breached: false,
      write: "delete",
    });
  });

  it("a passing host that was already passing writes nothing", () => {
    expect(nextProbeFailures(0, { ok: true }).write).toBeNull();
  });

  it("the counter key names the hostname, not the path", () => {
    expect(probeFailuresKey(new URL("https://a.test/api/health/live").hostname)).toBe(
      "alert-probe-failures:a.test",
    );
  });

  it("two URLs sharing a hostname are refused", () => {
    expect(() => parseProbeUrls("https://a.test/x,https://a.test/y")).toThrow(/a\.test twice/);
    expect(parseProbeUrls(" https://a.test/x , ,https://b.test/x ")).toHaveLength(2);
    expect(parseProbeUrls(undefined)).toEqual([]);
  });

  it("an unparseable stored alert counts as none", () => {
    expect(parseStoredAlert("not json")).toBeNull();
    expect(parseStoredAlert('{"firstAt":"x","lastSentAt":"y"}')).toBeNull();
  });
});

// ---- Handler ---------------------------------------------------------------------------------

const BASE = "https://app.test";
const ENV = {
  APP_BASE_URL: BASE,
  JOB_INVOCATION_TOKEN: "tok_secret",
  ALERT_ENVIRONMENT: "production",
  ALERT_EMAIL_FROM: "no-reply@merqify.com",
  ALERT_EMAIL_TO: "alerts@example.test",
};
const TICK = { cron: "*/15 * * * *" } as Parameters<typeof scheduler.scheduled>[0];
const WARM = { cron: WARMUP_CRON } as Parameters<typeof scheduler.scheduled>[0];
const DAILY = { cron: DAILY_CRON } as Parameters<typeof scheduler.scheduled>[0];
const CTX = {} as Parameters<typeof scheduler.scheduled>[2];

function memoryKv(
  initial: Record<string, string> = {},
  opts: { throwOnGet?: string; throwOnPut?: boolean } = {},
) {
  const data = new Map(Object.entries(initial));
  const kv = {
    get: vi.fn(async (key: string) => {
      if (opts.throwOnGet && key.startsWith(opts.throwOnGet)) throw new Error("kv get down");
      return data.get(key) ?? null;
    }),
    put: vi.fn(async (key: string, value: string) => {
      if (opts.throwOnPut) throw new Error("kv put down");
      data.set(key, value);
    }),
    delete: vi.fn(async (key: string) => {
      data.delete(key);
    }),
  };
  return { kv: kv as unknown as KVNamespace & typeof kv, data };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

const FINDINGS = {
  checkedAt: "2026-12-28T12:00:00.000Z",
  since: "2026-12-28T11:45:00.000Z",
  errorRate: { count: 0, threshold: 10, baselinePer15m: 0, breached: false },
  paymentRefused: 0,
  paymentStuck: 0,
  webhookMissed: 0,
  checkoutErrors: 0,
};

interface SentEmail {
  from: { name: string; email: string };
  to: string;
  subject: string;
  html: string;
  text?: string;
}

describe("scheduled handler: alerting", () => {
  let fetchSpy: ReturnType<typeof vi.fn>;
  let logSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;
  let send: ReturnType<typeof vi.fn<(message: SentEmail) => Promise<unknown>>>;
  let routes: Record<string, () => Response | Promise<Response>>;

  beforeEach(() => {
    routes = {
      [`${BASE}/api/health`]: () => json({ status: "ok", db: { ok: true } }),
      [`${BASE}/api/jobs/check-alerts`]: () => json(FINDINGS),
      "https://a.test/api/health/live": () => json({ status: "ok", commit: "abc" }),
      "https://b.test/api/health/live": () => json({ status: "ok", commit: "abc" }),
    };
    fetchSpy = vi.fn(async (url: string) => {
      const handler = routes[String(url)];
      return handler ? handler() : json({ ok: true });
    });
    vi.stubGlobal("fetch", fetchSpy);
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    send = vi.fn(async (_message: SentEmail): Promise<unknown> => ({}));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    logSpy.mockRestore();
    errorSpy.mockRestore();
  });

  const fetched = (): string[] => fetchSpy.mock.calls.map((c) => String(c[0]));
  const logs = (): string[] => logSpy.mock.calls.map((c: unknown[]) => String(c[0]));
  const errors = (): string[] => errorSpy.mock.calls.map((c: unknown[]) => String(c[0]));
  const subjects = (): string[] => send.mock.calls.map((c) => c[0].subject);
  const probeEnv = (kv: KVNamespace) => ({
    ...ENV,
    JOB_SIGNALS: kv,
    ALERT_EMAIL: { send },
    ALERT_PROBE_URLS: "https://a.test/api/health/live,https://b.test/api/health/live",
  });

  describe("4-minute site check (R2, R3)", () => {
    it("checks every URL on every tick, and a healthy run writes no KV", async () => {
      const { kv } = memoryKv();
      await scheduler.scheduled(WARM, probeEnv(kv), CTX);
      expect(fetched()).toEqual([
        "https://a.test/api/health/live",
        "https://b.test/api/health/live",
      ]);
      expect(kv.put).not.toHaveBeenCalled();
      expect(kv.delete).not.toHaveBeenCalled();
      expect(send).not.toHaveBeenCalled();
    });

    it("the warm-up ping is unchanged when the schedule says ping", async () => {
      const t = Date.now();
      const schedule = JSON.stringify({
        v: 1,
        enabled: true,
        activityEnabled: false,
        activityMinutes: 30,
        windows: [[new Date(t - 60_000).toISOString(), new Date(t + 3_600_000).toISOString()]],
        validUntil: new Date(t + 86_400_000).toISOString(),
        generatedAt: new Date(t).toISOString(),
      });
      const { kv } = memoryKv({ "db-warmup:schedule": schedule });
      await scheduler.scheduled(WARM, probeEnv(kv), CTX);
      expect(fetched()[0]).toBe(`${BASE}/api/jobs/warm-db`);
      expect(fetched()).toHaveLength(3);
    });

    it("site down after two failed ticks, one email, then resolved on a pass", async () => {
      routes["https://a.test/api/health/live"] = () => json({ error: "nope" }, 404);
      const { kv, data } = memoryKv();
      const env = probeEnv(kv);

      await scheduler.scheduled(WARM, env, CTX);
      expect(send).not.toHaveBeenCalled();
      expect(data.get("alert-probe-failures:a.test")).toBe("1");

      await scheduler.scheduled(WARM, env, CTX);
      expect(subjects()).toEqual(["[ALERT] site down: a.test"]);
      const body = (send.mock.calls[0][0] as { text: string }).text;
      expect(body).toContain("https://a.test/api/health/live failed 2 checks in a row");
      expect(body).toContain("status 404");
      expect(send.mock.calls[0][0]).toMatchObject({
        to: "alerts@example.test",
        from: { name: "MerQify alerts", email: "no-reply@merqify.com" },
      });

      await scheduler.scheduled(WARM, env, CTX);
      expect(subjects()).toHaveLength(1); // still down, within the hour

      routes["https://a.test/api/health/live"] = () => json({ status: "ok" });
      await scheduler.scheduled(WARM, env, CTX);
      expect(subjects()).toEqual(["[ALERT] site down: a.test", "[RESOLVED] site down: a.test"]);
      expect(data.has("alert-probe-failures:a.test")).toBe(false);
      expect(data.has(alertKey("site-down:a.test"))).toBe(false);
    });

    it("a timeout, a network error and a 200 without status ok all fail the check", async () => {
      const timeout = Object.assign(new Error("timed out"), { name: "TimeoutError" });
      const cases: [() => Promise<Response>, string][] = [
        [async () => Promise.reject(timeout), "timeout"],
        [async () => Promise.reject(new TypeError("fetch failed")), "network error"],
        [async () => json({ status: "degraded" }), "status not ok"],
      ];
      for (const [handler, reason] of cases) {
        send.mockClear();
        routes["https://a.test/api/health/live"] = handler;
        const { kv } = memoryKv({ "alert-probe-failures:a.test": "1" });
        await scheduler.scheduled(WARM, probeEnv(kv), CTX);
        expect(subjects()).toEqual(["[ALERT] site down: a.test"]);
        expect((send.mock.calls[0][0] as { text: string }).text).toContain(`(last: ${reason})`);
      }
    });
  });

  describe("15-minute gate (R5)", () => {
    it("an idle tick: no health or route request, no alert KV write, alerts=skipped", async () => {
      const { kv } = memoryKv();
      await scheduler.scheduled(TICK, { ...ENV, JOB_SIGNALS: kv, ALERT_EMAIL: { send } }, CTX);
      expect(fetched()).toEqual([]);
      expect(kv.put).not.toHaveBeenCalled();
      expect(logs().find((l) => l.startsWith("scheduler tick"))).toMatch(/ alerts=skipped$/);
    });

    it("a selected job opens it, after the jobs, and logs alerts=ran", async () => {
      const { kv } = memoryKv({ "error-events:last-at": new Date().toISOString() });
      await scheduler.scheduled(TICK, { ...ENV, JOB_SIGNALS: kv, ALERT_EMAIL: { send } }, CTX);
      expect(fetched()).toEqual([
        `${BASE}${ERROR_RATE_PATH}`,
        `${BASE}/api/health`,
        `${BASE}/api/jobs/check-alerts`,
      ]);
      expect(logs().find((l) => l.startsWith("scheduler tick"))).toMatch(/ alerts=ran$/);
    });

    it("the warm-up schedule saying ping opens it with no jobs", async () => {
      const t = Date.now();
      const schedule = JSON.stringify({
        v: 1,
        enabled: true,
        activityEnabled: false,
        activityMinutes: 30,
        windows: [[new Date(t - 60_000).toISOString(), new Date(t + 3_600_000).toISOString()]],
        validUntil: new Date(t + 86_400_000).toISOString(),
        generatedAt: new Date(t).toISOString(),
      });
      const { kv } = memoryKv({ "db-warmup:schedule": schedule });
      await scheduler.scheduled(TICK, { ...ENV, JOB_SIGNALS: kv }, CTX);
      expect(fetched()).toEqual([`${BASE}/api/health`, `${BASE}/api/jobs/check-alerts`]);
    });

    it("an open error-rate alert opens it, so the resolved email can go", async () => {
      const stored = JSON.stringify({ firstAt: iso(-30 * 60_000), lastSentAt: iso(-30 * 60_000) });
      const { kv } = memoryKv({ [alertKey("error-rate")]: stored });
      await scheduler.scheduled(TICK, { ...ENV, JOB_SIGNALS: kv, ALERT_EMAIL: { send } }, CTX);
      expect(subjects()).toEqual(["[RESOLVED] error rate: app.test"]);
    });

    it("never on the daily run", async () => {
      const { kv } = memoryKv();
      await scheduler.scheduled(DAILY, { ...ENV, JOB_SIGNALS: kv }, CTX);
      expect(fetched()).not.toContain(`${BASE}/api/health`);
      expect(fetched()).not.toContain(`${BASE}/api/jobs/check-alerts`);
    });

    it("never where alerting is not configured", async () => {
      const { kv } = memoryKv({ "error-events:last-at": new Date().toISOString() });
      const { ALERT_ENVIRONMENT: _omit, ...unconfigured } = ENV;
      await scheduler.scheduled(TICK, { ...unconfigured, JOB_SIGNALS: kv }, CTX);
      expect(fetched()).toEqual([`${BASE}${ERROR_RATE_PATH}`]);
    });
  });

  describe("database down (R6)", () => {
    const openGate = () => memoryKv({ "error-events:last-at": new Date().toISOString() });

    it("a failure then a pass 30 s later: no alert", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout"] });
      let calls = 0;
      routes[`${BASE}/api/health`] = () =>
        ++calls === 1
          ? json({ status: "degraded", db: { ok: false } }, 503)
          : json({ db: { ok: true } });
      const { kv } = openGate();
      const run = scheduler.scheduled(
        TICK,
        { ...ENV, JOB_SIGNALS: kv, ALERT_EMAIL: { send } },
        CTX,
      );
      await vi.advanceTimersByTimeAsync(DB_RETRY_DELAY_MS);
      await run;
      expect(calls).toBe(2);
      expect(send).not.toHaveBeenCalled();
    });

    it("two failures, including a 200 with db.ok false: one alert", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout"] });
      routes[`${BASE}/api/health`] = () => json({ status: "ok", db: { ok: false } });
      const { kv } = openGate();
      const run = scheduler.scheduled(
        TICK,
        { ...ENV, JOB_SIGNALS: kv, ALERT_EMAIL: { send } },
        CTX,
      );
      await vi.advanceTimersByTimeAsync(DB_RETRY_DELAY_MS);
      await run;
      expect(subjects()).toEqual(["[ALERT] database down: app.test"]);
      expect((send.mock.calls[0][0] as { text: string }).text).toContain("db.ok false");
    });
  });

  describe("since cursor (R9)", () => {
    it("a 200 stores checkedAt as the next since, and the stored since is sent", async () => {
      const { kv, data } = memoryKv({
        "error-events:last-at": new Date().toISOString(),
        [ALERT_CHECK_SINCE_KEY]: "2026-12-28T11:30:00.000Z",
      });
      await scheduler.scheduled(TICK, { ...ENV, JOB_SIGNALS: kv }, CTX);
      const call = fetchSpy.mock.calls.find((c) => String(c[0]).endsWith("/api/jobs/check-alerts"));
      expect(JSON.parse(String((call![1] as RequestInit).body))).toEqual({
        since: "2026-12-28T11:30:00.000Z",
      });
      expect((call![1] as RequestInit).headers).toMatchObject({ "x-job-token": "tok_secret" });
      expect(data.get(ALERT_CHECK_SINCE_KEY)).toBe(FINDINGS.checkedAt);
    });

    it("a 500 or a thrown fetch leaves since unchanged and logs it", async () => {
      for (const handler of [
        () => json({ error: "boom" }, 500),
        () => Promise.reject(new TypeError("fetch failed")),
      ]) {
        errorSpy.mockClear();
        routes[`${BASE}/api/jobs/check-alerts`] = handler as () => Response;
        const { kv, data } = memoryKv({
          "error-events:last-at": new Date().toISOString(),
          [ALERT_CHECK_SINCE_KEY]: "2026-12-28T11:30:00.000Z",
        });
        await scheduler.scheduled(TICK, { ...ENV, JOB_SIGNALS: kv }, CTX);
        expect(data.get(ALERT_CHECK_SINCE_KEY)).toBe("2026-12-28T11:30:00.000Z");
        expect(
          errors().some((l) => l.includes("/api/jobs/check-alerts") && l.includes("since kept")),
        ).toBe(true);
      }
    });
  });

  describe("sending never stops the run (R14)", () => {
    const breaching = () => {
      routes[`${BASE}/api/jobs/check-alerts`] = () => json({ ...FINDINGS, paymentRefused: 2 });
    };

    it("a rejected send is logged, and the state still applied", async () => {
      breaching();
      send.mockRejectedValue(new Error("rejected by Cloudflare"));
      const { kv, data } = memoryKv({ "error-events:last-at": new Date().toISOString() });
      await scheduler.scheduled(TICK, { ...ENV, JOB_SIGNALS: kv, ALERT_EMAIL: { send } }, CTX);
      expect(
        errors().some((l) => l.startsWith("alert email failed: [ALERT] payment refused")),
      ).toBe(true);
      expect(data.has(alertKey("payment-refused"))).toBe(true);
    });

    it("no ALERT_EMAIL binding: the exact skip line, and the state still applied", async () => {
      breaching();
      const { kv, data } = memoryKv({ "error-events:last-at": new Date().toISOString() });
      await scheduler.scheduled(TICK, { ...ENV, JOB_SIGNALS: kv }, CTX);
      expect(logs().some((l) => l.startsWith("alert email skipped: no ALERT_EMAIL binding"))).toBe(
        true,
      );
      expect(data.has(alertKey("payment-refused"))).toBe(true);
    });

    it("a throwing alert-state read counts as no stored alert", async () => {
      breaching();
      const stored = JSON.stringify({ firstAt: iso(0), lastSentAt: new Date().toISOString() });
      const { kv } = memoryKv(
        { "error-events:last-at": new Date().toISOString(), [alertKey("payment-refused")]: stored },
        { throwOnGet: "alert:" },
      );
      await scheduler.scheduled(TICK, { ...ENV, JOB_SIGNALS: kv, ALERT_EMAIL: { send } }, CTX);
      expect(subjects()).toEqual(["[ALERT] payment refused: app.test"]);
    });

    it("a throwing KV write is logged, nothing throws, and the selected jobs still ran", async () => {
      breaching();
      const { kv } = memoryKv(
        { "error-events:last-at": new Date().toISOString() },
        { throwOnPut: true },
      );
      await expect(
        scheduler.scheduled(TICK, { ...ENV, JOB_SIGNALS: kv, ALERT_EMAIL: { send } }, CTX),
      ).resolves.toBeUndefined();
      expect(fetched()[0]).toBe(`${BASE}${ERROR_RATE_PATH}`);
      expect(errors().some((l) => l.startsWith("alert state write of"))).toBe(true);
      expect(subjects()).toEqual(["[ALERT] payment refused: app.test"]);
    });
  });
});
