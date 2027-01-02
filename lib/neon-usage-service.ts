import { getPrisma } from "@/lib/db";
import { fromWire, summariseUsage, type NeonUsagePush, type UsageReport } from "@/lib/neon-usage";
import {
  insertNeonUsageSnapshots,
  listNeonUsageSnapshotsSince,
} from "@/lib/repositories/neon-usage";

/**
 * #1975 — request-scoped facade for the daily Neon usage report. Beside, not inside,
 * `lib/repositories/` (tests/repository-purity.test.ts): this file supplies the client; the
 * repository takes it as a parameter. The figures are `lib/neon-usage.ts`'s, so the page and the
 * tests agree on one definition.
 */

/** Enough history for the 14-day table, plus the pair that starts it. */
const HISTORY_DAYS = 16;
const DAY_MS = 24 * 60 * 60 * 1000;

export async function recordNeonUsagePush(
  push: NeonUsagePush,
): Promise<{ written: number; skipped: number }> {
  return insertNeonUsageSnapshots(getPrisma(), push.snapshots.map(fromWire));
}

export async function getNeonUsageReport(now: Date): Promise<UsageReport> {
  const since = new Date(now.getTime() - HISTORY_DAYS * DAY_MS);
  return summariseUsage(await listNeonUsageSnapshotsSince(getPrisma(), since), now);
}
