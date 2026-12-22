import { getPrisma, getPrismaWs } from "@/lib/db";
import {
  getReferralOffer as getReferralOfferRepo,
  setReferralOffer as setReferralOfferRepo,
  type ReferralOffer,
  type SetReferralOfferResult,
} from "@/lib/repositories/referral-offer";

/**
 * Request-scoped facade over `lib/repositories/referral-offer.ts` (#1902). The vendor is passed in
 * by the caller (resolved from the request host by `requireVendorRole` or `getCurrentVendorId`).
 */
export function getReferralOffer(vendorId: string): Promise<ReferralOffer> {
  return getReferralOfferRepo(getPrisma(), vendorId);
}

/** `getPrismaWs()`: the save is an interactive transaction with an `updateMany` (#382). */
export function setReferralOffer(
  vendorId: string,
  offer: ReferralOffer,
): Promise<SetReferralOfferResult> {
  return setReferralOfferRepo(getPrismaWs(), vendorId, offer);
}
