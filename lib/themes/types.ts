/**
 * Pure, DB-free contracts for storefront themes (#1925).
 *
 * Mirrors the pattern used by `lib/product-grid-density.ts`: enum unions and defaults live here
 * rather than importing from `@prisma/client`, so UI components, validators, and unit tests stay
 * runtime- and database-independent.
 *
 * A theme is code: a folder under `components/themes/<key>/` plus a manifest in
 * `lib/themes/registry.ts`. The database stores only which theme a vendor uses and the settings
 * below. Themes read data and call the existing services; they never write.
 */

export type ThemeIndustry = "GROCERY" | "RESTAURANT" | "GENERAL";

export type ThemeStatus = "AVAILABLE" | "BETA" | "COMING_SOON";

export type StorefrontThemeKey = "classic-grocery" | "modern-grocery" | "restaurant";

export type FontPreset = "POPPINS" | "PLUS_JAKARTA" | "INTER" | "DM_SANS" | "PLAYFAIR_DISPLAY";

export type HeroStyle = "SPLIT_PROMO" | "FULL_BLEED" | "COMPACT_BANNER";

export const DEFAULT_THEME_KEY: StorefrontThemeKey = "classic-grocery";
export const DEFAULT_FONT_PRESET: FontPreset = "POPPINS";
export const DEFAULT_HERO_STYLE: HeroStyle = "SPLIT_PROMO";

export const FONT_PRESETS: readonly FontPreset[] = [
  "POPPINS",
  "PLUS_JAKARTA",
  "INTER",
  "DM_SANS",
  "PLAYFAIR_DISPLAY",
];

export const HERO_STYLES: readonly HeroStyle[] = ["SPLIT_PROMO", "FULL_BLEED", "COMPACT_BANNER"];

export interface ThemeCapabilities {
  supportsDietaryBadges: boolean;
  supportsCategoryRail: boolean;
  /**
   * Item options (size, extras, spice level). No theme may claim this until item options exist in
   * the catalogue, basket and order model — #1925's restaurant commerce comment.
   */
  supportsModifiers: boolean;
}

export interface VendorThemeSettings {
  activeThemeKey: string;
  fontPreset: FontPreset;
  heroStyle: HeroStyle;
  showPromoStrip: boolean;
  showDietaryBadges: boolean;
  showTrustStrip: boolean;
}

/** The settings a theme can read: every `VendorThemeSettings` key except the theme choice. */
export type ThemeSettingKey = Exclude<keyof VendorThemeSettings, "activeThemeKey">;

export interface ThemeManifest {
  key: StorefrontThemeKey;
  industry: ThemeIndustry;
  status: ThemeStatus;
  label: string;
  description: string;
  highlights: readonly string[];
  capabilities: ThemeCapabilities;
  defaultFontPreset: FontPreset;
  /**
   * The settings this theme's components actually read. `/staff/themes` shows a control only for
   * these and `updateThemeSettings` writes only these, so a merchant never changes a setting that
   * does nothing.
   */
  settings: readonly ThemeSettingKey[];
}

export const DEFAULT_VENDOR_THEME_SETTINGS: VendorThemeSettings = {
  activeThemeKey: DEFAULT_THEME_KEY,
  fontPreset: DEFAULT_FONT_PRESET,
  heroStyle: DEFAULT_HERO_STYLE,
  showPromoStrip: true,
  showDietaryBadges: true,
  showTrustStrip: true,
};
