"use server";

import { revalidatePath } from "next/cache";
import { requireVendorRole } from "@/lib/auth-rbac";
import { updateVendorStorefrontConfig } from "@/lib/vendor-service";
import {
  THEME_REGISTRY,
  parseFontPreset,
  parseHeroStyle,
  parseStorefrontThemeKey,
} from "@/lib/themes/registry";
import type { ThemeSettingsFormState } from "@/lib/themes/form";
import type { VendorThemeSettings } from "@/lib/themes/types";

function refusal(status: 401 | 403): string {
  return status === 401
    ? "You must be signed in to do that."
    : "You don't have permission to do that.";
}

function revalidateStorefrontThemePaths() {
  revalidatePath("/", "layout");
  revalidatePath("/staff/themes");
}

/**
 * #1925 — saves the settings the theme in `activeThemeKey` reads, and nothing else: a setting
 * outside that theme's manifest `settings` is left as it is, so switching back to another theme
 * restores what was chosen for it. Never touches products, categories, prices, promotions,
 * delivery rules or orders.
 */
export async function updateThemeSettings(
  _prevState: ThemeSettingsFormState,
  formData: FormData,
): Promise<ThemeSettingsFormState> {
  const auth = await requireVendorRole("ADMIN");
  if (!auth.ok) {
    return { error: refusal(auth.status), saved: false, message: null };
  }

  const themeKey = parseStorefrontThemeKey(formData.get("activeThemeKey"));
  if (!themeKey.ok) return { error: themeKey.error.message, saved: false, message: null };
  const reads = new Set(THEME_REGISTRY[themeKey.value].settings);

  const update: Partial<Omit<VendorThemeSettings, "activeThemeKey">> = {};
  if (reads.has("fontPreset")) {
    const fontPreset = parseFontPreset(formData.get("fontPreset"));
    if (!fontPreset.ok) return { error: fontPreset.error.message, saved: false, message: null };
    update.fontPreset = fontPreset.value;
  }
  if (reads.has("heroStyle")) {
    const heroStyle = parseHeroStyle(formData.get("heroStyle"));
    if (!heroStyle.ok) return { error: heroStyle.error.message, saved: false, message: null };
    update.heroStyle = heroStyle.value;
  }
  // An unticked checkbox is absent from FormData, so absence means "off" for a setting this
  // theme reads.
  if (reads.has("showPromoStrip")) update.showPromoStrip = formData.get("showPromoStrip") === "on";
  if (reads.has("showDietaryBadges")) {
    update.showDietaryBadges = formData.get("showDietaryBadges") === "on";
  }
  if (reads.has("showTrustStrip")) update.showTrustStrip = formData.get("showTrustStrip") === "on";

  await updateVendorStorefrontConfig(auth.vendorId, update);

  revalidateStorefrontThemePaths();
  return { error: null, saved: true, message: "Theme settings saved." };
}

/**
 * #1925 — one-click apply of an available theme. Writes the theme choice only: colours, settings,
 * products, categories, prices, promotions and business settings are untouched.
 */
export async function applyStorefrontThemeLayout(
  themeKey: string,
): Promise<{ ok: boolean; error: string | null }> {
  const auth = await requireVendorRole("ADMIN");
  if (!auth.ok) return { ok: false, error: refusal(auth.status) };

  const parsed = parseStorefrontThemeKey(themeKey);
  if (!parsed.ok) return { ok: false, error: parsed.error.message };

  await updateVendorStorefrontConfig(auth.vendorId, { activeThemeKey: parsed.value });

  revalidateStorefrontThemePaths();
  return { ok: true, error: null };
}
