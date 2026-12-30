import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { clampSince, errorRateThreshold, CHECKOUT_PATH_PREFIXES } from "@/lib/alert-checks";
import { countAlertSignals } from "@/lib/repositories/alert-checks";

/**
 * #437 R7, R8 — the token-gated `/api/jobs/check-alerts` route, its `since` clamp, its threshold
 * formula and the filters behind each count. The service is mocked for the route's branches; the
 * repository is driven with a client double that records every `count` call.
 */

const check = vi.fn();
vi.mock("@/lib/alert-checks-service", () => ({ getAlertChecksService: () => ({ check }) }));

const route = await import("@/app/api/jobs/check-alerts/route");

const originalEnv = { ...process.env };
const TOKEN = "job-test-token";

function post(token: string | null, body?: string) {
  return new Request("https://app.test/api/jobs/check-alerts", {
    method: "POST",
    headers: token === null ? {} : { "x-job-token": token },
    body,
  });
}

beforeEach(() => {
  process.env = { ...originalEnv, JOB_INVOCATION_TOKEN: TOKEN };
  check.mockReset().mockResolvedValue({ checkedAt: "2026-12-28T12:00:00.000Z" });
});
afterEach(() => {
  process.env = { ...originalEnv };
  vi.restoreAllMocks();
});

describe("POST /api/jobs/check-alerts (R7)", () => {
  it("503 when JOB_INVOCATION_TOKEN is unset, and does no work", async () => {
    delete process.env.JOB_INVOCATION_TOKEN;
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await route.POST(post(TOKEN))).status).toBe(503);
    expect(check).not.toHaveBeenCalled();
  });

  it("401 with a missing or wrong token", async () => {
    expect((await route.POST(post(null))).status).toBe(401);
    expect((await route.POST(post("wrong-token-xx"))).status).toBe(401);
    expect(check).not.toHaveBeenCalled();
  });

  it("405 for GET", () => {
    expect(route.GET().status).toBe(405);
  });

  it("200 passes a valid since through, and returns the service's result", async () => {
    const since = new Date(Date.now() - 10 * 60_000).toISOString();
    const res = await route.POST(post(TOKEN, JSON.stringify({ since })));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ checkedAt: "2026-12-28T12:00:00.000Z" });
    expect((check.mock.calls[0][0] as Date).toISOString()).toBe(since);
  });

  it("no body, or a body that is not JSON, is clamped to 24 hours", async () => {
    for (const body of [undefined, "not json"]) {
      check.mockClear();
      const before = Date.now();
      await route.POST(post(TOKEN, body));
      const since = (check.mock.calls[0][0] as Date).getTime();
      expect(before - since).toBeGreaterThanOrEqual(24 * 3600_000 - 1000);
      expect(before - since).toBeLessThanOrEqual(24 * 3600_000 + 1000);
    }
  });
});

describe("clampSince (R7)", () => {
  const now = new Date("2026-12-28T12:00:00.000Z");
  const dayAgo = "2026-12-27T12:00:00.000Z";

  it("keeps a valid since", () => {
    expect(clampSince("2026-12-28T11:45:00.000Z", now).toISOString()).toBe(
      "2026-12-28T11:45:00.000Z",
    );
  });

  it("missing, garbage, future and older than 24 h all become 24 h ago", () => {
    for (const raw of [
      undefined,
      null,
      42,
      "garbage",
      "2026-12-28T13:00:00.000Z",
      "2026-12-20T00:00:00.000Z",
    ]) {
      expect(clampSince(raw, now).toISOString(), String(raw)).toBe(dayAgo);
    }
  });
});

describe("errorRateThreshold (R8)", () => {
  it("baseline 0 -> threshold 10 (the floor)", () => {
    expect(errorRateThreshold(0)).toEqual({ baselinePer15m: 0, threshold: 10 });
  });

  it("6720 errors in 7 days -> baseline 10 per 15 minutes, threshold 20", () => {
    expect(errorRateThreshold(6720)).toEqual({ baselinePer15m: 10, threshold: 20 });
  });

  it("rounds 2 × baseline up", () => {
    expect(errorRateThreshold(3700).threshold).toBe(Math.max(Math.ceil((2 * 3700) / 672), 10));
    expect(errorRateThreshold(3700).threshold).toBe(12);
  });
});

describe("countAlertSignals filters (R8)", () => {
  it("each count uses its own table and filter", async () => {
    const calls: { model: string; where: unknown }[] = [];
    const counter = (model: string) => ({
      count: vi.fn(async ({ where }: { where: unknown }) => {
        calls.push({ model, where });
        return calls.length;
      }),
    });
    const prisma = {
      errorEvent: counter("errorEvent"),
      paymentBindingRefusal: counter("paymentBindingRefusal"),
      paymentReconciliation: counter("paymentReconciliation"),
    };
    const windowStart = new Date("2026-12-28T11:45:00.000Z");
    const baselineStart = new Date("2026-12-21T12:00:00.000Z");
    const since = new Date("2026-12-28T11:30:00.000Z");

    const result = await countAlertSignals(prisma as never, { windowStart, baselineStart, since });

    expect(calls).toEqual([
      { model: "errorEvent", where: { createdAt: { gte: windowStart } } },
      { model: "errorEvent", where: { createdAt: { gte: baselineStart } } },
      { model: "paymentBindingRefusal", where: { createdAt: { gte: since } } },
      { model: "paymentReconciliation", where: { exhaustedAt: { gte: since } } },
      {
        model: "paymentReconciliation",
        where: { lastOutcome: "CONFIRMED", lastAttemptAt: { gte: since } },
      },
      {
        model: "errorEvent",
        where: {
          createdAt: { gte: since },
          OR: [
            { path: { startsWith: "/checkout" } },
            { path: { startsWith: "/api/webhooks/stripe" } },
          ],
        },
      },
    ]);
    expect(CHECKOUT_PATH_PREFIXES).toEqual(["/checkout", "/api/webhooks/stripe"]);
    expect(result).toEqual({
      errorsInWindow: 1,
      errorsInBaseline: 2,
      paymentRefused: 3,
      paymentStuck: 4,
      webhookMissed: 5,
      checkoutErrors: 6,
    });
  });
});
