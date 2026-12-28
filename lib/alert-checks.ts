import { ERROR_RATE_THRESHOLD, ERROR_RATE_WINDOW_MS } from "@/lib/error-rate";

/**
 * The alert checks' pure rules (#437, Phase 0 slice 2): the `since` clamp, the error-rate threshold
 * and the checkout path prefixes. Imports nothing with I/O, like `lib/error-rate.ts`, so the route's
 * arithmetic is tested with plain values. The queries are in `lib/repositories/alert-checks.ts`, the
 * request-scoped facade in `lib/alert-checks-service.ts`.
 */

/** The furthest back one check looks for events (R7): a day of scheduler downtime at most. */
export const ALERT_SINCE_MAX_MS = 24 * 60 * 60 * 1000;

/** The baseline period (R8): seven days of `ErrorEvent` rows. */
export const ERROR_BASELINE_MS = 7 * 24 * 60 * 60 * 1000;

/** Fifteen-minute windows in the baseline period: 7 × 24 × 4 = 672. */
export const ERROR_BASELINE_WINDOWS = ERROR_BASELINE_MS / ERROR_RATE_WINDOW_MS;

/** `ErrorEvent.path` prefixes counted as checkout errors (R8). Paths are stored query-stripped. */
export const CHECKOUT_PATH_PREFIXES = ["/checkout", "/api/webhooks/stripe"] as const;

/**
 * R7: the `since` the route counts events from. Missing, unparseable, in the future or older than
 * 24 hours: 24 hours before `now`.
 */
export function clampSince(raw: unknown, now: Date): Date {
  const floor = new Date(now.getTime() - ALERT_SINCE_MAX_MS);
  if (typeof raw !== "string") return floor;
  const at = Date.parse(raw);
  if (Number.isNaN(at) || at > now.getTime() || at < floor.getTime()) return floor;
  return new Date(at);
}

/** R8: `max(ceil(2 × baseline per 15 minutes), ERROR_RATE_THRESHOLD)`. */
export function errorRateThreshold(baselineCount: number): {
  baselinePer15m: number;
  threshold: number;
} {
  const baselinePer15m = baselineCount / ERROR_BASELINE_WINDOWS;
  return {
    baselinePer15m,
    threshold: Math.max(Math.ceil(2 * baselinePer15m), ERROR_RATE_THRESHOLD),
  };
}
