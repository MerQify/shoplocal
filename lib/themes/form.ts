import type { FontPreset, HeroStyle, VendorThemeSettings } from "./types";

/**
 * Plain UI option metadata and `useActionState` shape for `/staff/themes`.
 * Kept outside `"use server"` modules because Server Action files may export only async functions
 * (CLAUDE.md). Copy is strictly vendor-neutral.
 */

export interface ThemeOptionMeta {
  label: string;
  description: string;
}

export const FONT_PRESET_OPTIONS: Record<FontPreset, ThemeOptionMeta> = {
  POPPINS: {
    label: "Poppins",
    description: "Rounded, friendly geometric sans-serif (the default).",
  },
  PLUS_JAKARTA: {
    label: "Plus Jakarta Sans",
    description: "Clean, contemporary sans-serif.",
  },
  INTER: {
    label: "Inter",
    description: "Crisp, neutral sans-serif that stays legible at small sizes.",
  },
  DM_SANS: {
    label: "DM Sans",
    description: "Warm, low-contrast sans-serif.",
  },
  PLAYFAIR_DISPLAY: {
    label: "Playfair Display + DM Sans",
    description: "Serif headings with DM Sans for everything else.",
  },
};

export const HERO_STYLE_OPTIONS: Record<HeroStyle, ThemeOptionMeta> = {
  SPLIT_PROMO: {
    label: "Split with promotions",
    description: "Your headline beside a carousel of your live promotions.",
  },
  FULL_BLEED: {
    label: "Full width",
    description: "One large banner across the page, with your headline and buttons.",
  },
  COMPACT_BANNER: {
    label: "Compact",
    description: "A shorter banner, so shoppers reach the deals and categories sooner.",
  },
};

export interface ThemeSettingsFormState {
  error: string | null;
  saved: boolean;
  message: string | null;
}

export const initialThemeSettingsState: ThemeSettingsFormState = {
  error: null,
  saved: false,
  message: null,
};

export const SECTION_TOGGLE_FIELDS: ReadonlyArray<{
  name: keyof Pick<VendorThemeSettings, "showPromoStrip" | "showDietaryBadges" | "showTrustStrip">;
  label: string;
  description: string;
}> = [
  {
    name: "showPromoStrip",
    label: "Deals strip",
    description: "Show your live promotions as a strip of cards on the homepage.",
  },
  {
    name: "showDietaryBadges",
    label: "Dietary badges",
    description: "Show the labels you have switched on (such as vegetarian) in the homepage hero.",
  },
  {
    name: "showTrustStrip",
    label: "Service strip",
    description: "Show delivery or collection, card payments and order updates on the homepage.",
  },
];
