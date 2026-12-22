import type { getPrisma, getPrismaWs } from "@/lib/db";
import { DEFAULT_REFERRAL_OFFER, type ReferralOffer } from "@/lib/referrals";
import { awardReferralBonusPoints } from "@/lib/repositories/loyalty";

/**
 * #1902 — a store's referral offer: the friend's discount, the friend's minimum order and the
 * referrer's bonus points, held on `VendorConfig` and set by a store admin at `/staff/loyalty`.
 *
 * Like every repository, each export takes its client and `vendorId` explicitly and reads no request
 * context, so the write's scope (this store's referral codes and nothing else) is provable against a
 * real database from a test. `lib/referral-offer-service.ts` is the request-scoped facade.
 */

type Db = ReturnType<typeof getPrisma>;
type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];
type AnyDb = Db | Tx;
type DbWs = ReturnType<typeof getPrismaWs>;

export type { ReferralOffer };

export async function getReferralOffer(db: AnyDb, vendorId: string): Promise<ReferralOffer> {
  const row = await db.vendorConfig.findUnique({
    where: { vendorId },
    select: {
      referralDiscountPence: true,
      referralMinOrderPence: true,
      referralRewardPoints: true,
    },
  });
  if (!row) return DEFAULT_REFERRAL_OFFER;
  return {
    discountPence: row.referralDiscountPence,
    minOrderPence: row.referralMinOrderPence,
    rewardPoints: row.referralRewardPoints,
  };
}

export type SetReferralOfferResult =
  { ok: true; codesUpdated: number } | { ok: false; reason: "NO_CONFIG" };

/**
 * Saves the offer and rewrites every referral code this store's customers hold — active or not —
 * to the new discount and minimum, in one transaction, so a link already shared always matches what
 * the panel and the terms say (owner decision, 22 Dec 2026). A referral code is a `DiscountCode`
 * with `referrerUserId` set; no other code is touched, and every write carries `vendorId`.
 *
 * `getPrismaWs()` only: an interactive transaction and an `updateMany`, neither of which the HTTP
 * adapter can run (#382).
 */
export async function setReferralOffer(
  prismaWs: DbWs,
  vendorId: string,
  offer: ReferralOffer,
): Promise<SetReferralOfferResult> {
  return prismaWs.$transaction(async (tx) => {
    const { count } = await tx.vendorConfig.updateMany({
      where: { vendorId },
      data: {
        referralDiscountPence: offer.discountPence,
        referralMinOrderPence: offer.minOrderPence,
        referralRewardPoints: offer.rewardPoints,
      },
    });
    if (count === 0) return { ok: false, reason: "NO_CONFIG" } as const;

    const codes = await tx.discountCode.updateMany({
      where: { vendorId, referrerUserId: { not: null } },
      data: { value: offer.discountPence, minSubtotalPence: offer.minOrderPence },
    });
    return { ok: true, codesUpdated: codes.count } as const;
  });
}

/**
 * #1902 R7 — the referrer's bonus for a paid referred order: the store's `rewardPoints` as they
 * stand now, read on the caller's transaction client. 0 awards nothing. Who earns it (the loyalty-off
 * gate, no self-referral) is decided by the caller, `confirmPayment`, before this runs.
 */
export async function awardStoreReferralBonus(
  tx: AnyDb,
  vendorId: string,
  referrerUserId: string,
): Promise<number> {
  const { rewardPoints } = await getReferralOffer(tx, vendorId);
  if (rewardPoints <= 0) return 0;
  return awardReferralBonusPoints(tx, vendorId, referrerUserId, rewardPoints);
}
