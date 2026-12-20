import { describe, expect, it } from "vitest";
import { promotionPlacement } from "@/lib/promotion-placement";

// #1872 R1 — the seven target combinations.
const base = { productId: null, bundleId: null, categoryId: null, discountCodeId: null };

describe("promotionPlacement (#1872 R1)", () => {
  it.each([
    ["store-wide with no code", {}, "widget"],
    ["store-wide with a code", { discountCodeId: "dc" }, "widget"],
    ["department with a code", { categoryId: "c", discountCodeId: "dc" }, "widget"],
    ["department with no code", { categoryId: "c" }, "carousel"],
    ["product with no code", { productId: "p" }, "carousel"],
    ["product with a code", { productId: "p", discountCodeId: "dc" }, "carousel"],
    ["bundle", { bundleId: "b" }, "carousel"],
  ] as const)("%s: %s", (_label, overrides, expected) => {
    expect(promotionPlacement({ ...base, ...overrides })).toBe(expected);
  });
});
