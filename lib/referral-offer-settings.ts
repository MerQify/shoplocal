import type { ReferralOffer } from "@/lib/referrals";

/**
 * #1902 — validating the Referral offer form at `/staff/loyalty`. A plain module, not `"use server"`:
 * a server-action file may export only async functions, and the form and its tests need these too.
 *
 * Limits (owner, 22 Dec 2026): discount £1-£20, minimum £0-£100, bonus 0-1,000 points, and the
 * discount may not be MORE than the minimum (equal is allowed). As the discount is at least £1, the
 * minimum is at least £1 in practice.
 */

export const REFERRAL_DISCOUNT_FIELD = "referralDiscount";
export const REFERRAL_MIN_ORDER_FIELD = "referralMinOrder";
export const REFERRAL_BONUS_POINTS_FIELD = "referralRewardPoints";

export const REFERRAL_DISCOUNT_MIN_PENCE = 100;
export const REFERRAL_DISCOUNT_MAX_PENCE = 2000;
export const REFERRAL_MIN_ORDER_MAX_PENCE = 10000;
export const REFERRAL_REWARD_POINTS_MAX = 1000;

export const REFERRAL_OFFER_ERRORS = {
  discount: "Enter a discount from £1.00 to £20.00.",
  minOrder: "Enter a minimum order from £0.00 to £100.00.",
  points: "Enter bonus points from 0 to 1,000.",
  discountAboveMinimum: "The discount can't be more than the minimum order.",
} as const;

export type ReferralOfferParse = { ok: true; offer: ReferralOffer } | { ok: false; error: string };

export interface ReferralOfferFormState {
  error: string | null;
  saved: boolean;
  codesUpdated: number;
}

export const initialReferralOfferFormState: ReferralOfferFormState = {
  error: null,
  saved: false,
  codesUpdated: 0,
};

/**
 * Pounds typed as "5", "5.5", "5.00" or "£5.00" → integer pence, or null. Parsed from the string,
 * never through a float, so "19.99" is exactly 1999.
 */
export function poundsToPence(raw: string): number | null {
  const match = /^£?(\d{1,6})(?:\.(\d{1,2}))?$/.exec(raw.trim());
  if (!match) return null;
  const pounds = Number(match[1]);
  const pence = match[2] === undefined ? 0 : Number(match[2].padEnd(2, "0"));
  return pounds * 100 + pence;
}

/** Pence → the "5.00" an input shows. */
export function penceToPounds(pence: number): string {
  return (pence / 100).toFixed(2);
}

export function parseReferralOffer(form: FormData): ReferralOfferParse {
  const discountPence = poundsToPence(String(form.get(REFERRAL_DISCOUNT_FIELD) ?? ""));
  if (
    discountPence === null ||
    discountPence < REFERRAL_DISCOUNT_MIN_PENCE ||
    discountPence > REFERRAL_DISCOUNT_MAX_PENCE
  ) {
    return { ok: false, error: REFERRAL_OFFER_ERRORS.discount };
  }

  const minOrderPence = poundsToPence(String(form.get(REFERRAL_MIN_ORDER_FIELD) ?? ""));
  if (minOrderPence === null || minOrderPence > REFERRAL_MIN_ORDER_MAX_PENCE) {
    return { ok: false, error: REFERRAL_OFFER_ERRORS.minOrder };
  }

  const rawPoints = String(form.get(REFERRAL_BONUS_POINTS_FIELD) ?? "").trim();
  const rewardPoints = /^\d{1,4}$/.test(rawPoints) ? Number(rawPoints) : NaN;
  if (!Number.isInteger(rewardPoints) || rewardPoints > REFERRAL_REWARD_POINTS_MAX) {
    return { ok: false, error: REFERRAL_OFFER_ERRORS.points };
  }

  if (discountPence > minOrderPence) {
    return { ok: false, error: REFERRAL_OFFER_ERRORS.discountAboveMinimum };
  }

  return { ok: true, offer: { discountPence, minOrderPence, rewardPoints } };
}
