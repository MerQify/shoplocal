import type { getPrisma } from "@/lib/db";
import { CHECKOUT_PATH_PREFIXES } from "@/lib/alert-checks";

/**
 * The counts behind the scheduled alert check (#437, Phase 0 slice 2). Read-only and platform-wide,
 * like `countRecentErrorEvents`: `ErrorEvent` has no vendor, and an alert is about the cell, not one
 * store. Plain `count` queries, so the HTTP client (`getPrisma()`) is right.
 */

type Client = ReturnType<typeof getPrisma>;

export interface AlertCounts {
  errorsInWindow: number;
  errorsInBaseline: number;
  paymentRefused: number;
  paymentStuck: number;
  webhookMissed: number;
  checkoutErrors: number;
}

export async function countAlertSignals(
  prisma: Client,
  input: { windowStart: Date; baselineStart: Date; since: Date },
): Promise<AlertCounts> {
  const { windowStart, baselineStart, since } = input;
  const [
    errorsInWindow,
    errorsInBaseline,
    paymentRefused,
    paymentStuck,
    webhookMissed,
    checkoutErrors,
  ] = await Promise.all([
    prisma.errorEvent.count({ where: { createdAt: { gte: windowStart } } }),
    prisma.errorEvent.count({ where: { createdAt: { gte: baselineStart } } }),
    prisma.paymentBindingRefusal.count({ where: { createdAt: { gte: since } } }),
    prisma.paymentReconciliation.count({ where: { exhaustedAt: { gte: since } } }),
    prisma.paymentReconciliation.count({
      where: { lastOutcome: "CONFIRMED", lastAttemptAt: { gte: since } },
    }),
    prisma.errorEvent.count({
      where: {
        createdAt: { gte: since },
        OR: CHECKOUT_PATH_PREFIXES.map((prefix) => ({ path: { startsWith: prefix } })),
      },
    }),
  ]);
  return {
    errorsInWindow,
    errorsInBaseline,
    paymentRefused,
    paymentStuck,
    webhookMissed,
    checkoutErrors,
  };
}
