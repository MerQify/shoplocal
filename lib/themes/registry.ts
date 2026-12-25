import type { ParseResult } from "@/lib/catalogue-form";
import {
  DEFAULT_THEME_KEY,
  FONT_PRESETS,
  HERO_STYLES,
  type FontPreset,
  type HeroStyle,
  type StorefrontThemeKey,
  type ThemeIndustry,
  type ThemeManifest,
} from "./types";

/**
 * Code-defined registry of storefront themes (#1925).
 *
 * Adding a theme means creating `components/themes/<key>/` (exporting `HomePage`, `Header` and
 * `Footer`), registering its manifest here, and adding it to `components/themes/resolve.ts`.
 *
 * Every `description` and `highlights` line must name something the theme's components render:
 * the gallery is a promise to the merchant. Product cards, category pages and product pages are
 * shared by every theme today, so no theme describes them. Copy stays vendor-neutral.
 */
export const THEME_REGISTRY: Record<StorefrontThemeKey, ThemeManifest> = {
  "classic-grocery": {
    key: "classic-grocery",
    industry: "GROCERY",
    status: "AVAILABLE",
    label: "Classic Grocery",
    description:
      "The storefront every store starts with: a hero beside your live promotions, a department strip and a trust strip.",
    highlights: [
      "Hero with a carousel of your live promotions",
      "Shop-by-department strip on the homepage",
      "Works with every colour preset",
    ],
    capabilities: {
      supportsDietaryBadges: false,
      supportsCategoryRail: false,
      supportsModifiers: false,
    },
    defaultFontPreset: "POPPINS",
    settings: ["fontPreset"],
  },
  "modern-grocery": {
    key: "modern-grocery",
    industry: "GROCERY",
    status: "AVAILABLE",
    label: "Modern Grocery",
    description:
      "A browse-first layout: a bar of category links under the header, a large hero, a deals strip and a shop-by-category grid.",
    highlights: [
      "Category links in a bar under the header",
      "Deals strip built from your live promotions",
      "Shop-by-category picture grid on the homepage",
    ],
    capabilities: {
      supportsDietaryBadges: true,
      supportsCategoryRail: true,
      supportsModifiers: false,
    },
    defaultFontPreset: "PLUS_JAKARTA",
    settings: ["fontPreset", "heroStyle", "showPromoStrip", "showDietaryBadges", "showTrustStrip"],
  },
  restaurant: {
    key: "restaurant",
    industry: "RESTAURANT",
    status: "AVAILABLE",
    label: "Restaurant & Takeaway",
    description:
      "A menu-first layout: menu-section tabs under the header, a compact ordering hero and your sections as large picture cards.",
    highlights: [
      "Menu-section tabs in a bar under the header",
      "Menu sections as large picture cards",
      "Meal-deal strip built from your live promotions",
    ],
    capabilities: {
      supportsDietaryBadges: true,
      supportsCategoryRail: true,
      supportsModifiers: false,
    },
    defaultFontPreset: "DM_SANS",
    settings: ["fontPreset", "showPromoStrip", "showDietaryBadges", "showTrustStrip"],
  },
};

export const ALL_THEMES: readonly ThemeManifest[] = Object.values(THEME_REGISTRY);

export function getThemeManifest(key: string): ThemeManifest | null {
  return Object.prototype.hasOwnProperty.call(THEME_REGISTRY, key)
    ? THEME_REGISTRY[key as StorefrontThemeKey]
    : null;
}

/**
 * Resolves a stored or requested theme key to an active, usable `StorefrontThemeKey`.
 * Unknown or unavailable (`COMING_SOON`) keys always fall back safely to `classic-grocery`.
 */
export function resolveActiveThemeKey(key: string | null | undefined): StorefrontThemeKey {
  if (!key) return DEFAULT_THEME_KEY;
  const manifest = getThemeManifest(key);
  if (!manifest || manifest.status === "COMING_SOON") return DEFAULT_THEME_KEY;
  return manifest.key;
}

export function resolveActiveTheme(key: string | null | undefined): ThemeManifest {
  return THEME_REGISTRY[resolveActiveThemeKey(key)];
}

export function listThemesByIndustry(industry?: ThemeIndustry): readonly ThemeManifest[] {
  if (!industry) return ALL_THEMES;
  return ALL_THEMES.filter((theme) => theme.industry === industry);
}

/** Exact enum / key parsers for server actions. Unknown values are refused, never guessed. */
export function parseStorefrontThemeKey(value: unknown): ParseResult<StorefrontThemeKey> {
  if (typeof value === "string") {
    const manifest = getThemeManifest(value);
    if (manifest && manifest.status !== "COMING_SOON") {
      return { ok: true, value: manifest.key };
    }
  }
  return {
    ok: false,
    error: { field: "activeThemeKey", message: "Choose an available storefront theme." },
  };
}

export function parseFontPreset(value: unknown): ParseResult<FontPreset> {
  if (typeof value === "string" && (FONT_PRESETS as readonly string[]).includes(value)) {
    return { ok: true, value: value as FontPreset };
  }
  return {
    ok: false,
    error: { field: "fontPreset", message: "Choose one of the available font presets." },
  };
}

export function parseHeroStyle(value: unknown): ParseResult<HeroStyle> {
  if (typeof value === "string" && (HERO_STYLES as readonly string[]).includes(value)) {
    return { ok: true, value: value as HeroStyle };
  }
  return {
    ok: false,
    error: { field: "heroStyle", message: "Choose one of the available hero styles." },
  };
}
