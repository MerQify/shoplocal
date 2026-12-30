import { getPrisma } from "@/lib/db";
import { ERROR_BASELINE_MS, errorRateThreshold } from "@/lib/alert-checks";
import { ERROR_RATE_WINDOW_MS, evaluateErrorRate } from "@/lib/error-rate";
import { countAlertSignals } from "@/lib/repositories/alert-checks";

/**
 * The request-scoped facade for `/api/jobs/check-alerts` (#437), for the same reason
 * `lib/error-rate-service.ts` exists: `app/` may not import `@/lib/db`. A client is constructed fresh
 * per call, never cached.
 */

export interface AlertCheckResult {
  checkedAt: string;
  since: string;
  errorRate: { count: number; threshold: number; baselinePer15m: number; breached: boolean };
  paymentRefused: number;
  paymentStuck: number;
  webhookMissed: number;
  checkoutErrors: number;
}

export function getAlertChecksService() {
  return {
    check: async (since: Date, now: Date = new Date()): Promise<AlertCheckResult> => {
      const windowStart = new Date(now.getTime() - ERROR_RATE_WINDOW_MS);
      const counts = await countAlertSignals(getPrisma(), {
        windowStart,
        baselineStart: new Date(now.getTime() - ERROR_BASELINE_MS),
        since,
      });
      const { baselinePer15m, threshold } = errorRateThreshold(counts.errorsInBaseline);
      const summary = evaluateErrorRate(counts.errorsInWindow, windowStart, threshold);
      return {
        checkedAt: now.toISOString(),
        since: since.toISOString(),
        errorRate: {
          count: summary.count,
          threshold: summary.threshold,
          baselinePer15m,
          breached: summary.breached,
        },
        paymentRefused: counts.paymentRefused,
        paymentStuck: counts.paymentStuck,
        webhookMissed: counts.webhookMissed,
        checkoutErrors: counts.checkoutErrors,
      };
    },
  };
}
