"use server";

import { revalidatePath } from "next/cache";
import { requireVendorRole } from "@/lib/auth-rbac";
import {
  addBonusPeriod,
  removeBonusPeriod,
  replaceExampleAmounts,
} from "@/lib/loyalty-bonus-service";
import {
  BONUS_ID_FIELD,
  parseBonusPeriod,
  parseExampleAmounts,
  type LoyaltySettingFormState,
} from "@/lib/loyalty-bonus-settings";

/**
 * #1908 R6 — `/staff/loyalty`'s Festive bonus periods and Example order amounts.
 *
 * ONLY ASYNC FUNCTIONS MAY BE EXPORTED FROM THIS FILE (#159); field names, limits and messages live
 * in `lib/loyalty-bonus-settings.ts`.
 *
 * `("ADMIN")` alone, matching the page, re-checked here because a server action is a public
 * endpoint. Every write is keyed on the authenticated admin's own vendor, never on a form field.
 */

const REFUSED: LoyaltySettingFormState = {
  error: "You don't have permission to change this store's loyalty settings.",
  saved: false,
};

export async function addLoyaltyBonusPeriod(
  _prev: LoyaltySettingFormState,
  formData: FormData,
): Promise<LoyaltySettingFormState> {
  const auth = await requireVendorRole("ADMIN");
  if (!auth.ok) return REFUSED;
  const parsed = parseBonusPeriod(formData);
  if (!parsed.ok) return { error: parsed.error, saved: false };
  await addBonusPeriod(auth.vendorId, parsed.period);
  revalidatePath("/staff/loyalty");
  return { error: null, saved: true };
}

export async function removeLoyaltyBonusPeriod(
  _prev: LoyaltySettingFormState,
  formData: FormData,
): Promise<LoyaltySettingFormState> {
  const auth = await requireVendorRole("ADMIN");
  if (!auth.ok) return REFUSED;
  const id = String(formData.get(BONUS_ID_FIELD) ?? "");
  if (id === "") return { error: "That period could not be found.", saved: false };
  await removeBonusPeriod(auth.vendorId, id);
  revalidatePath("/staff/loyalty");
  return { error: null, saved: true };
}

export async function saveLoyaltyExampleAmounts(
  _prev: LoyaltySettingFormState,
  formData: FormData,
): Promise<LoyaltySettingFormState> {
  const auth = await requireVendorRole("ADMIN");
  if (!auth.ok) return REFUSED;
  const parsed = parseExampleAmounts(formData);
  if (!parsed.ok) return { error: parsed.error, saved: false };
  await replaceExampleAmounts(auth.vendorId, parsed.amountsPence);
  revalidatePath("/staff/loyalty");
  return { error: null, saved: true };
}
