import type { getPrisma, getPrismaWs } from "@/lib/db";
import type { BonusPeriod } from "@/lib/loyalty";
import { calendarDayToUtcMidnight } from "@/lib/local-datetime";

/**
 * #1908 — a store's festive bonus periods and its worked-examples amounts, the two settings
 * `/staff/loyalty` adds. The ONLY DB access for them.
 *
 * Like every repository, each export takes its client and `vendorId` explicitly and reads no request
 * context; every query and write carries `vendorId`, so one store can never read or change
 * another's. `lib/loyalty-bonus-service.ts` is the request-scoped facade.
 *
 * Dates are UK calendar days. They are stored as the UTC midnight of the day (`lib/local-datetime.ts`,
 * the same convention as `Inventory.expectedRestockDate`) and handed out as `YYYY-MM-DD` strings,
 * which compare correctly as plain strings.
 */

type Db = ReturnType<typeof getPrisma>;
type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];
type AnyDb = Db | Tx;
type DbWs = ReturnType<typeof getPrismaWs>;

export interface StoredBonusPeriod extends BonusPeriod {
  id: string;
  /** #1913 — the Ending Soon bonus card's picture: a relative storage key, or null. */
  imageKey: string | null;
  /** #1913 — an AI picture not yet approved by a store admin (staff-side only, as banners). */
  imageNeedsReview: boolean;
}

const dayOf = (stored: Date) => stored.toISOString().slice(0, 10);

export async function listBonusPeriods(db: AnyDb, vendorId: string): Promise<StoredBonusPeriod[]> {
  const rows = await db.loyaltyBonusPeriod.findMany({
    where: { vendorId },
    select: {
      id: true,
      name: true,
      startDate: true,
      endDate: true,
      imageKey: true,
      imageNeedsReview: true,
    },
    orderBy: [{ startDate: "asc" }, { createdAt: "asc" }],
  });
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    startDay: dayOf(r.startDate),
    endDay: dayOf(r.endDate),
    imageKey: r.imageKey,
    imageNeedsReview: r.imageKey !== null && r.imageNeedsReview,
  }));
}

/** Adds one period. The days are already validated `YYYY-MM-DD` strings (`lib/loyalty-bonus-settings.ts`). */
export async function addBonusPeriod(
  db: Db,
  vendorId: string,
  input: { name: string; startDay: string; endDay: string },
): Promise<void> {
  const startDate = calendarDayToUtcMidnight(input.startDay);
  const endDate = calendarDayToUtcMidnight(input.endDay);
  if (!startDate || !endDate) throw new Error("addBonusPeriod: not a calendar day");
  await db.loyaltyBonusPeriod.create({
    data: { vendorId, name: input.name, startDate, endDate },
  });
}

/** Removes one of THIS store's periods; another store's id matches nothing. Returns how many went. */
export async function removeBonusPeriod(db: Db, vendorId: string, id: string): Promise<number> {
  const { count } = await db.loyaltyBonusPeriod.deleteMany({ where: { id, vendorId } });
  return count;
}

/**
 * #1913 R2 — sets (or, with `imageKey: null`, clears) the picture of one of THIS store's periods.
 * Another store's id matches nothing. Returns how many rows changed. `getPrismaWs()` only:
 * `updateMany` crashes over the HTTP adapter even on zero rows (#382).
 */
export async function setBonusPeriodImage(
  prismaWs: DbWs,
  vendorId: string,
  id: string,
  input: { imageKey: string | null; imageNeedsReview: boolean },
): Promise<number> {
  const { count } = await prismaWs.loyaltyBonusPeriod.updateMany({
    where: { id, vendorId },
    data: {
      imageKey: input.imageKey,
      imageNeedsReview: input.imageKey !== null && input.imageNeedsReview,
    },
  });
  return count;
}

export async function listExampleAmounts(db: AnyDb, vendorId: string): Promise<number[]> {
  const rows = await db.loyaltyExampleAmount.findMany({
    where: { vendorId },
    select: { amountPence: true },
    orderBy: [{ sortOrder: "asc" }, { amountPence: "asc" }],
  });
  return rows.map((r) => r.amountPence);
}

/**
 * Replaces the store's example amounts in one transaction. `getPrismaWs()` only: an interactive
 * transaction with `createMany`, which the HTTP adapter cannot run (#382).
 */
export async function replaceExampleAmounts(
  prismaWs: DbWs,
  vendorId: string,
  amountsPence: readonly number[],
): Promise<void> {
  await prismaWs.$transaction(async (tx) => {
    await tx.loyaltyExampleAmount.deleteMany({ where: { vendorId } });
    await tx.loyaltyExampleAmount.createMany({
      data: amountsPence.map((amountPence, sortOrder) => ({ vendorId, amountPence, sortOrder })),
    });
  });
}
