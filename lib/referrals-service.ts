import { getPrisma } from "@/lib/db";
import { getCurrentVendorId } from "@/lib/tenant";
import { DEFAULT_REFERRAL_OFFER, type ReferralOffer } from "@/lib/referrals";
import { getReferralOffer } from "@/lib/repositories/referral-offer";
import {
  countReferralRedemptions,
  getOrCreateReferralCode,
} from "@/lib/repositories/referral-codes";

export interface ReferralStats {
  /** Empty when the code could not be read or created — callers then show no share link. */
  referralCode: string;
  completedCount: number;
  discountOffPence: number;
  /** #1902 — the store's referral minimum order, pence. */
  minOrderPence: number;
  rewardPoints: number;
}

/**
 * Request-scoped facade for a shopper's referral code and how often it has been used.
 *
 * #991 — the code row is created HERE, awaited, the first time it is needed (get-or-create), instead
 * of by a fire-and-forget `ensureReferralDiscountCode(...).catch(() => {})` after the response. So a
 * code is only ever shown once it exists and can be redeemed. A failure must not take down the
 * storefront chrome (`StorefrontChrome` renders this for every signed-in shopper), so it is logged
 * — never swallowed — and reported as an empty code, which the referral card renders as
 * "unavailable" rather than sharing a link that would not work.
 */
export async function getReferralStats(userId: string): Promise<ReferralStats> {
  try {
    const prisma = getPrisma();
    const vendorId = await getCurrentVendorId();
    // #1902 — the store's own offer, read alongside the code; the copy and the code agree.
    const [referralCode, completedCount, offer] = await Promise.all([
      getOrCreateReferralCode(prisma, vendorId, userId),
      countReferralRedemptions(prisma, vendorId, userId),
      getReferralOffer(prisma, vendorId),
    ]);
    return { referralCode, completedCount, ...asStats(offer) };
  } catch (error) {
    console.error("Referrals: reading or creating the shopper's referral code failed", error);
    // No code is shared in this branch (the card shows "unavailable"), so the defaults only fill
    // the copy around it.
    return { referralCode: "", completedCount: 0, ...asStats(DEFAULT_REFERRAL_OFFER) };
  }
}

function asStats(offer: ReferralOffer) {
  return {
    discountOffPence: offer.discountPence,
    minOrderPence: offer.minOrderPence,
    rewardPoints: offer.rewardPoints,
  };
}
