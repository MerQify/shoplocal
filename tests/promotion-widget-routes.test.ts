import { describe, expect, it } from "vitest";
import { isWidgetRoute } from "@/lib/promotion-widget-routes";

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
