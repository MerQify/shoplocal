"use server";

import { revalidatePath } from "next/cache";
import { requireVendorRole } from "@/lib/auth-rbac";
import { setReferralOffer } from "@/lib/referral-offer-service";
import { parseReferralOffer, type ReferralOfferFormState } from "@/lib/referral-offer-settings";

/**
 * #1902 R4 — the Referral offer form on `/staff/loyalty`: the friend's discount, the friend's
 * minimum order and the referrer's bonus points.
 *
 * ONLY ASYNC FUNCTIONS MAY BE EXPORTED FROM THIS FILE (#159); the form state, field names and
 * limits live in `lib/referral-offer-settings.ts`.
 *
 * `("ADMIN")` alone, matching the page: the referral offer is money off every referred order, an
 * owner decision. It runs `requireVendorRole` itself because a server action is a public endpoint,
 * and the write is keyed on the authenticated admin's own vendor, never on a form field. An invalid
 * value saves nothing, and a save also rewrites every referral code the store's customers hold.
 */
export async function saveReferralOffer(
  _prev: ReferralOfferFormState,
  formData: FormData,
): Promise<ReferralOfferFormState> {
  const auth = await requireVendorRole("ADMIN");
  if (!auth.ok) {
    return {
      error: "You don't have permission to change this store's referral offer.",
      saved: false,
      codesUpdated: 0,
    };
  }

  const parsed = parseReferralOffer(formData);
  if (!parsed.ok) return { error: parsed.error, saved: false, codesUpdated: 0 };

  const result = await setReferralOffer(auth.vendorId, parsed.offer);
  if (!result.ok) {
    return { error: "This store has no settings record yet.", saved: false, codesUpdated: 0 };
  }

  revalidatePath("/staff/loyalty");
  return { error: null, saved: true, codesUpdated: result.codesUpdated };
}
