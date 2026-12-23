import { getLoyaltyRepository } from "@/lib/loyalty-service";
import { maxTierMultiplier, type LoyaltyRatesData, type LoyaltyTier } from "@/lib/loyalty";
import { getReferralStats } from "@/lib/referrals-service";
import { buildReferralUrl, DEFAULT_REFERRAL_OFFER } from "@/lib/referrals";
import { getReferralOffer } from "@/lib/referral-offer-service";
import { listBonusPeriods, listExampleAmounts } from "@/lib/loyalty-bonus-service";
import { calendarDayInZone } from "@/lib/local-datetime";
import { getCurrentVendorId } from "@/lib/tenant";
import type { RewardsData } from "@/components/rewards/RewardsPanel";

/**
 * #1908 — the store's rates card data: its tiers, festive bonus periods and example amounts, with
 * today's UK calendar day decided here on the server so the card and the earn path agree on "today".
 */
export async function getLoyaltyRates(
  vendorId: string,
  config: { pointsPerPoundEarned: number; pencePerPointRedeemed: number },
  tiers: LoyaltyTier[],
  now: Date = new Date(),
): Promise<LoyaltyRatesData> {
  const [periods, exampleAmountsPence] = await Promise.all([
    listBonusPeriods(vendorId),
    listExampleAmounts(vendorId),
  ]);
  return {
    pointsPerPoundEarned: config.pointsPerPoundEarned,
    pencePerPointRedeemed: config.pencePerPointRedeemed,
    tiers,
    periods: periods.map(({ name, startDay, endDay }) => ({ name, startDay, endDay })),
    today: calendarDayInZone(now),
    exampleAmountsPence,
  };
}

/**
 * Service facade resolving unified loyalty and referral data for a shopper.
 * Used by StorefrontChrome (server SSR) and /api/rewards (client polling).
 */
export async function getRewardsDataForUser(
  userId: string | null,
  baseUrl: string,
): Promise<RewardsData> {
  const loyalty = getLoyaltyRepository();
  const config = await loyalty.config();

  // #1101 / #1034 — a vendor with loyalty off runs no referral scheme, so nothing below may run for
  // it: `getReferralStats` would CREATE a live, redeemable referral code for every signed-in shopper,
  // and the loyalty reads would be discarded (the chrome renders no launcher for this vendor).
  if (!config.loyaltyEnabled) {
    return {
      authenticated: userId !== null,
      loyaltyEnabled: false,
      balancePoints: 0,
      expiryDate: null,
      pointsPerPoundEarned: config.pointsPerPoundEarned,
      pencePerPointRedeemed: config.pencePerPointRedeemed,
      minRedeemPoints: config.minRedeemPoints,
      maxMultiplier: 1,
      rates: null,
      referralCode: "",
      referralsCompleted: 0,
      referralUrl: "",
      discountOffPence: DEFAULT_REFERRAL_OFFER.discountPence,
      minOrderPence: DEFAULT_REFERRAL_OFFER.minOrderPence,
      rewardPoints: DEFAULT_REFERRAL_OFFER.rewardPoints,
    };
  }

  // #1908 — every visitor of a loyalty store, signed in or not, sees how the store's rewards work,
  // so the tiers are read for both. They also give the accordion's best multiplier.
  const vendorId = await getCurrentVendorId();
  const tiers = await loyalty.tiers();
  const rates = await getLoyaltyRates(vendorId, config, tiers);

  if (!userId) {
    // #1902 — a signed-out visitor still reads the store's offer in "Refer your friends".
    const offer = await getReferralOffer(vendorId);
    return {
      authenticated: false,
      loyaltyEnabled: true,
      balancePoints: 0,
      expiryDate: null,
      pointsPerPoundEarned: config.pointsPerPoundEarned,
      pencePerPointRedeemed: config.pencePerPointRedeemed,
      minRedeemPoints: config.minRedeemPoints,
      maxMultiplier: maxTierMultiplier(tiers),
      rates,
      referralCode: "",
      referralsCompleted: 0,
      referralUrl: "",
      discountOffPence: offer.discountPence,
      minOrderPence: offer.minOrderPence,
      rewardPoints: offer.rewardPoints,
    };
  }

  // #1908 — no rolling-window spend read any more: the tier is per order, not per shopper.
  const [balance, referralStats] = await Promise.all([
    loyalty.balance(userId, config),
    getReferralStats(userId),
  ]);

  let expiryDate: string | null = null;
  if (
    config.pointsExpiryMonths &&
    balance.lastActivityAt &&
    !balance.lapsed &&
    balance.balancePoints > 0
  ) {
    const deadline = new Date(balance.lastActivityAt);
    deadline.setUTCMonth(deadline.getUTCMonth() + config.pointsExpiryMonths);
    expiryDate = deadline.toLocaleDateString("en-GB", {
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  }

  // #991 — an empty code means it could not be read or created; share no link rather than `?ref=`.
  const referralUrl = referralStats.referralCode
    ? buildReferralUrl(baseUrl, referralStats.referralCode)
    : "";

  return {
    authenticated: true,
    loyaltyEnabled: true,
    balancePoints: balance.balancePoints,
    expiryDate,
    pointsPerPoundEarned: config.pointsPerPoundEarned,
    pencePerPointRedeemed: config.pencePerPointRedeemed,
    minRedeemPoints: config.minRedeemPoints,
    maxMultiplier: maxTierMultiplier(tiers),
    rates,
    referralCode: referralStats.referralCode,
    referralsCompleted: referralStats.completedCount,
    referralUrl,
    discountOffPence: referralStats.discountOffPence,
    minOrderPence: referralStats.minOrderPence,
    rewardPoints: referralStats.rewardPoints,
  };
}
