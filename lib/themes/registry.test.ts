import { describe, expect, it } from "vitest";
import {
  ALL_THEMES,
  THEME_REGISTRY,
  getThemeManifest,
  listThemesByIndustry,
  parseFontPreset,
  parseHeroStyle,
  parseStorefrontThemeKey,
  resolveActiveTheme,
  resolveActiveThemeKey,
} from "./registry";
import { DEFAULT_THEME_KEY } from "./types";

describe("theme registry (#1925)", () => {
  it("registers exactly the three themes, all available", () => {
    expect(Object.keys(THEME_REGISTRY).sort()).toEqual([
      "classic-grocery",
      "modern-grocery",
      "restaurant",
    ]);
    for (const theme of ALL_THEMES) expect(theme.status).toBe("AVAILABLE");
  });

  it.each([null, undefined, "", "unknown-theme", "__proto__", "constructor", "toString"])(
    "falls back to classic-grocery for %j",
    (input) => {
      expect(resolveActiveThemeKey(input)).toBe(DEFAULT_THEME_KEY);
      expect(DEFAULT_THEME_KEY).toBe("classic-grocery");
    },
  );

  it.each(["classic-grocery", "modern-grocery", "restaurant"])("passes %s through", (key) => {
    expect(resolveActiveThemeKey(key)).toBe(key);
    expect(resolveActiveTheme(key).key).toBe(key);
  });

  it("does not leak Object.prototype properties from getThemeManifest", () => {
    expect(getThemeManifest("constructor")).toBeNull();
    expect(getThemeManifest("__proto__")).toBeNull();
  });

  it("no theme claims item options before they exist", () => {
    for (const theme of ALL_THEMES) expect(theme.capabilities.supportsModifiers).toBe(false);
  });

  it("declares exactly the settings each theme's components read", () => {
    expect(THEME_REGISTRY["classic-grocery"].settings).toEqual(["fontPreset"]);
    expect(THEME_REGISTRY["modern-grocery"].settings).toEqual([
      "fontPreset",
      "heroStyle",
      "showPromoStrip",
      "showDietaryBadges",
      "showTrustStrip",
    ]);
    expect(THEME_REGISTRY.restaurant.settings).toEqual([
      "fontPreset",
      "showPromoStrip",
      "showDietaryBadges",
      "showTrustStrip",
    ]);
  });

  it("filters themes by industry", () => {
    expect(listThemesByIndustry().length).toBe(ALL_THEMES.length);
    expect(listThemesByIndustry("GROCERY").map((t) => t.key)).toEqual([
      "classic-grocery",
      "modern-grocery",
    ]);
    expect(listThemesByIndustry("RESTAURANT").map((t) => t.key)).toEqual(["restaurant"]);
  });

  it("keeps theme copy vendor-neutral and free of claims no theme renders", () => {
    for (const theme of ALL_THEMES) {
      const text =
        `${theme.label} ${theme.description} ${theme.highlights.join(" ")}`.toLowerCase();
      for (const word of ["aheed", "srimart", "skvp", "product card", "mobile bar", "item card"]) {
        expect(text).not.toContain(word);
      }
      for (const word of ["modifier", "prep time", "quick-add"]) {
        expect(text).not.toContain(word);
      }
    }
  });

  it("parses only exact available theme keys and enum values", () => {
    expect(parseStorefrontThemeKey("restaurant")).toEqual({ ok: true, value: "restaurant" });
    expect(parseStorefrontThemeKey("unknown-theme").ok).toBe(false);
    expect(parseStorefrontThemeKey("CLASSIC-GROCERY").ok).toBe(false);
    expect(parseFontPreset("PLUS_JAKARTA")).toEqual({ ok: true, value: "PLUS_JAKARTA" });
    expect(parseFontPreset("plus_jakarta").ok).toBe(false);
    expect(parseHeroStyle("FULL_BLEED")).toEqual({ ok: true, value: "FULL_BLEED" });
    expect(parseHeroStyle("banner").ok).toBe(false);
  });
});
