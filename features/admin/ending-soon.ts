"use server";

import { revalidatePath } from "next/cache";
import { requireVendorRole } from "@/lib/auth-rbac";
import { setEndingSoonMaxDeals } from "@/lib/vendor-service";
import {
  ENDING_SOON_MAX_DEALS_ERROR,
  ENDING_SOON_MAX_DEALS_FIELD,
  endingSoonMaxDealsSchema,
  type EndingSoonSettingsFormState,
} from "@/lib/ending-soon-settings";

/**
 * #1896 R22 — "Most Ending Soon deals shown", the write `/staff/storefront`'s Ending Soon section
 * makes.
 *
 * ONLY ASYNC FUNCTIONS MAY BE EXPORTED FROM THIS FILE (#159); the form state and bounds live in
 * `lib/ending-soon-settings.ts`.
 *
 * `("ADMIN")` alone, matching the page. The write is keyed on the authenticated ADMIN's own vendor,
 * so it can never touch another vendor's config row. A value outside 1-20 saves nothing.
 */
export async function saveEndingSoonSettings(
  _prev: EndingSoonSettingsFormState,
  formData: FormData,
): Promise<EndingSoonSettingsFormState> {
  const auth = await requireVendorRole("ADMIN");
  if (!auth.ok) {
    return { error: "You don't have permission to change this.", saved: false };
  }

  const raw = formData.get(ENDING_SOON_MAX_DEALS_FIELD);
  const parsed = endingSoonMaxDealsSchema.safeParse(
    typeof raw === "string" && raw.trim() !== "" ? raw.trim() : Number.NaN,
  );
  if (!parsed.success) {
    return { error: ENDING_SOON_MAX_DEALS_ERROR, saved: false };
  }

  const changed = await setEndingSoonMaxDeals(auth.vendorId, parsed.data);
  if (changed === 0) {
    return { error: "This store has no settings record yet.", saved: false };
  }

  revalidatePath("/staff/storefront");
  return { error: null, saved: true };
}
