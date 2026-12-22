import { describe, expect, it } from "vitest";
import { isAutoExpandRoute, isWidgetRoute } from "@/lib/promotion-widget-routes";

/**
 * #1906 (owner decision, 22 Dec 2026) — the Ending Soon tab and panel show on the home page only.
 * Until then (#1872 R10, #1896 R13) they also showed on departments, search, products and bundles.
 * The Shop page keeps its own server-rendered Ending Soon row, which this file does not govern.
 */

const OTHER_SHOP_PAGES = [
  "/categories",
  "/categories/fresh",
  "/categories/fresh/sub",
  "/search",
  "/products/some-product",
  "/bundles",
  "/bundles/some-bundle",
];

const NEVER = [
  "/cart",
  "/checkout",
  "/checkout/AHE-1",
  "/account",
  "/account/orders",
  "/login",
  "/register",
  "/orders/x",
  "/privacy",
  "/help",
  "/whatsapp-offers",
  "/products",
  "/categoriesx",
  "//",
];

describe("isWidgetRoute (#1906 R1)", () => {
  it("shows on the home page", () => {
    expect(isWidgetRoute("/")).toBe(true);
  });

  it.each([...OTHER_SHOP_PAGES, ...NEVER])("hides on %s", (path) => {
    expect(isWidgetRoute(path)).toBe(false);
  });

  it("hides when the pathname is unknown", () => {
    expect(isWidgetRoute(null)).toBe(false);
  });
});

describe("isAutoExpandRoute (#1906 R2)", () => {
  it("may open by itself on the home page", () => {
    expect(isAutoExpandRoute("/")).toBe(true);
  });

  it.each([...OTHER_SHOP_PAGES, ...NEVER])("never opens by itself on %s", (path) => {
    expect(isAutoExpandRoute(path)).toBe(false);
  });

  it("never opens by itself when the pathname is unknown", () => {
    expect(isAutoExpandRoute(null)).toBe(false);
  });

  it("opens by itself only where it shows (subset rule)", () => {
    for (const path of ["/", ...OTHER_SHOP_PAGES, ...NEVER]) {
      if (isAutoExpandRoute(path)) expect(isWidgetRoute(path)).toBe(true);
    }
  });
});
