import { getPrisma, getPrismaWs } from "@/lib/db";
import {
  addBonusPeriod as addBonusPeriodRepo,
  listBonusPeriods as listBonusPeriodsRepo,
  listExampleAmounts as listExampleAmountsRepo,
  removeBonusPeriod as removeBonusPeriodRepo,
  replaceExampleAmounts as replaceExampleAmountsRepo,
  type StoredBonusPeriod,
} from "@/lib/repositories/loyalty-bonus";

/**
 * Request-scoped facade over `lib/repositories/loyalty-bonus.ts` (#1908). The vendor is passed in by
 * the caller, resolved from the request host by `requireVendorRole` or `getCurrentVendorId`.
 */
export function listBonusPeriods(vendorId: string): Promise<StoredBonusPeriod[]> {
  return listBonusPeriodsRepo(getPrisma(), vendorId);
}

export function addBonusPeriod(
  vendorId: string,
  period: { name: string; startDay: string; endDay: string },
): Promise<void> {
  return addBonusPeriodRepo(getPrisma(), vendorId, period);
}

export function removeBonusPeriod(vendorId: string, id: string): Promise<number> {
  return removeBonusPeriodRepo(getPrisma(), vendorId, id);
}

export function listExampleAmounts(vendorId: string): Promise<number[]> {
  return listExampleAmountsRepo(getPrisma(), vendorId);
}

/** `getPrismaWs()`: a delete-then-createMany in one interactive transaction (#382). */
export function replaceExampleAmounts(vendorId: string, amountsPence: number[]): Promise<void> {
  return replaceExampleAmountsRepo(getPrismaWs(), vendorId, amountsPence);
}
