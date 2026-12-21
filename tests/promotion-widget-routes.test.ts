import { describe, expect, it } from "vitest";
import { isAutoExpandRoute, isWidgetRoute } from "@/lib/promotion-widget-routes";

describe("isWidgetRoute (#1872 R10)", () => {
  it.each([
    "/",
    "/categories",
    "/categories/fresh",
    "/categories/fresh/sub",
    "/search",
    "/products/some-product",
    "/bundles",
    "/bundles/some-bundle",
  ])("shows on %s", (path) => {
    expect(isWidgetRoute(path)).toBe(true);
  });

  it.each([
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
  ])("hides on %s", (path) => {
    expect(isWidgetRoute(path)).toBe(false);
  });

  it("hides when the pathname is unknown", () => {
    expect(isWidgetRoute(null)).toBe(false);
  });
});

describe("isAutoExpandRoute (#1872 R10, R14, amended 20 Dec 2026; #1896 R13)", () => {
  it.each(["/", "/categories/fresh", "/categories/fresh/sub", "/search"])(
    "may open by itself on %s",
    (path) => {
      expect(isAutoExpandRoute(path)).toBe(true);
    },
  );

  it.each([
    "/products/some-product",
    "/bundles",
    "/bundles/some-bundle",
    "/cart",
    "/checkout",
    "/account",
    "/login",
    "/privacy",
    "/whatsapp-offers",
    "/categoriesx",
    // #1896 R13 — the Shop page's own Ending Soon row shows the same deals.
    "/categories",
  ])("never opens by itself on %s", (path) => {
    expect(isAutoExpandRoute(path)).toBe(false);
  });

  it("never opens by itself when the pathname is unknown", () => {
    expect(isAutoExpandRoute(null)).toBe(false);
  });

  it("is a subset of the pages that show the widget", () => {
    for (const path of ["/", "/categories", "/categories/x", "/search"]) {
      expect(isWidgetRoute(path)).toBe(true);
    }
  });
});
