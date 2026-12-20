import { describe, expect, it } from "vitest";
import { promotionFingerprint } from "@/lib/promotion-fingerprint";
import type { PromotionRow } from "@/lib/repositories/promotions";
import { promotionRow } from "./fixtures/promotion-row";

const base = promotionRow({
  headline: "Weekend offer",
  subtitle: "On everything",
  imageKey: "promotions/a.webp",
  badgeText: "New",
  callToActionText: "Shop now",
  linkUrl: "/categories",
  discountCodeId: "dc",
  discountCode: {
    id: "dc",
    code: "SAVE10",
    kind: "PERCENTAGE",
    value: 10,
    minSubtotalPence: 2000,
    startsAt: new Date("2026-12-01T00:00:00Z"),
    endsAt: null,
    isActive: true,
    remainingRedemptions: null,
  },
});
const code = base.discountCode!;

describe("promotionFingerprint (#1872 R6)", () => {
  it("is 8 lowercase hex characters and stable", () => {
    expect(promotionFingerprint(base)).toMatch(/^[0-9a-f]{8}$/);
    expect(promotionFingerprint(base)).toBe(promotionFingerprint({ ...base }));
  });

  const material: [string, Partial<PromotionRow>][] = [
    ["headline", { headline: "Other" }],
    ["subtitle", { subtitle: null }],
    ["imageKey", { imageKey: "promotions/b.webp" }],
    ["badgeText", { badgeText: "Hot" }],
    ["callToActionText", { callToActionText: "Go" }],
    ["linkUrl", { linkUrl: "/search" }],
    ["the code", { discountCode: { ...code, code: "SAVE20" } }],
    ["the code's kind", { discountCode: { ...code, kind: "FIXED_AMOUNT" } }],
    ["the code's value", { discountCode: { ...code, value: 15 } }],
    ["the code's minimum", { discountCode: { ...code, minSubtotalPence: 2500 } }],
    ["removing the code", { discountCode: null }],
  ];
  it.each(material)("changes when %s changes", (_label, change) => {
    expect(promotionFingerprint({ ...base, ...change })).not.toBe(promotionFingerprint(base));
  });

  const administrative: [string, Partial<PromotionRow>][] = [
    ["priority", { priority: 99 }],
    ["startsAt", { startsAt: new Date("2027-01-01") }],
    ["endsAt", { endsAt: new Date("2027-02-01") }],
    ["isActive", { isActive: false }],
    ["audienceSegment", { audienceSegment: "NEW_CUSTOMER" }],
    ["channel", { channel: "WHATSAPP" }],
    ["updatedAt", { updatedAt: new Date("2027-03-01") }],
  ];
  it.each(administrative)("does not change when %s changes", (_label, change) => {
    expect(promotionFingerprint({ ...base, ...change })).toBe(promotionFingerprint(base));
  });
});
