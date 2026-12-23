"use server";

import { revalidatePath } from "next/cache";
import { requireVendorRole } from "@/lib/auth-rbac";
import {
  addBonusPeriod,
  listBonusPeriods,
  removeBonusPeriod,
  replaceExampleAmounts,
  setBonusPeriodImage,
} from "@/lib/loyalty-bonus-service";
import {
  BONUS_ID_FIELD,
  parseBonusPeriod,
  parseExampleAmounts,
  type LoyaltySettingFormState,
  BONUS_IMAGE_MESSAGES,
  bonusImageKeyPrefix,
  type BonusImageActionResult,
  type BonusImageSource,
} from "@/lib/loyalty-bonus-settings";
import { getStorage } from "@/lib/storage";
import {
  IMAGE_CONTENT_TYPE,
  MAX_IMAGE_BYTES,
  type ImageActionResult,
  type UploadTicket,
} from "@/lib/product-image";

/**
 * #1908 R6 — `/staff/loyalty`'s Festive bonus periods and Example order amounts.
 *
 * ONLY ASYNC FUNCTIONS MAY BE EXPORTED FROM THIS FILE (#159); field names, limits and messages live
 * in `lib/loyalty-bonus-settings.ts`.
 *
 * `("ADMIN")` alone, matching the page, re-checked here because a server action is a public
 * endpoint. Every write is keyed on the authenticated admin's own vendor, never on a form field.
 */

const PRESIGN_TTL_SECONDS = 300;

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

// ---- #1913 R3 — a bonus period's picture ---------------------------------------------------------

/** A presigned PUT for a new picture under this store's own prefix (as `requestPromotionBannerUpload`). */
export async function requestBonusImageUpload(
  byteLength: number,
): Promise<ImageActionResult<UploadTicket>> {
  const auth = await requireVendorRole("ADMIN");
  if (!auth.ok) return { ok: false, error: BONUS_IMAGE_MESSAGES.refused };
  if (!(byteLength > 0) || byteLength > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      error: `Picture must be between 1 byte and ${MAX_IMAGE_BYTES / (1024 * 1024)} MB.`,
    };
  }
  const key = `${bonusImageKeyPrefix(auth.vendorId)}${crypto.randomUUID()}.webp`;
  const url = await getStorage().presignPut(key, IMAGE_CONTENT_TYPE, PRESIGN_TTL_SECONDS);
  return { ok: true, value: { url, key } };
}

/** Saves an uploaded or AI picture on one of this store's periods; an AI picture is flagged. */
export async function setLoyaltyBonusImage(
  periodId: string,
  imageKey: string,
  source: BonusImageSource,
): Promise<BonusImageActionResult> {
  const auth = await requireVendorRole("ADMIN");
  if (!auth.ok) return { ok: false, error: BONUS_IMAGE_MESSAGES.refused };
  if (
    typeof imageKey !== "string" ||
    !imageKey.startsWith(bonusImageKeyPrefix(auth.vendorId)) ||
    imageKey.includes("..")
  ) {
    return { ok: false, error: BONUS_IMAGE_MESSAGES.badKey };
  }
  const changed = await setBonusPeriodImage(auth.vendorId, String(periodId), {
    imageKey,
    imageNeedsReview: source === "ai",
  });
  if (changed === 0) return { ok: false, error: BONUS_IMAGE_MESSAGES.noPeriod };
  revalidatePath("/staff/loyalty");
  return { ok: true };
}

/** Clears the AI flag: a store admin has checked the picture. */
export async function approveLoyaltyBonusImage(periodId: string): Promise<BonusImageActionResult> {
  const auth = await requireVendorRole("ADMIN");
  if (!auth.ok) return { ok: false, error: BONUS_IMAGE_MESSAGES.refused };
  const period = (await listBonusPeriods(auth.vendorId)).find((p) => p.id === String(periodId));
  if (!period) return { ok: false, error: BONUS_IMAGE_MESSAGES.noPeriod };
  await setBonusPeriodImage(auth.vendorId, period.id, {
    imageKey: period.imageKey,
    imageNeedsReview: false,
  });
  revalidatePath("/staff/loyalty");
  return { ok: true };
}

/** Removes a period's picture; the card falls back to the rewards medallion. */
export async function removeLoyaltyBonusImage(periodId: string): Promise<BonusImageActionResult> {
  const auth = await requireVendorRole("ADMIN");
  if (!auth.ok) return { ok: false, error: BONUS_IMAGE_MESSAGES.refused };
  const changed = await setBonusPeriodImage(auth.vendorId, String(periodId), {
    imageKey: null,
    imageNeedsReview: false,
  });
  if (changed === 0) return { ok: false, error: BONUS_IMAGE_MESSAGES.noPeriod };
  revalidatePath("/staff/loyalty");
  return { ok: true };
}
