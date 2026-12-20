import type { PromotionRow } from "@/lib/repositories/promotions";

/** A live website promotion for everyone, store-wide, with no code. Override what a case needs. */
export function promotionRow(overrides: Partial<PromotionRow> = {}): PromotionRow {
  return {
    id: "promo-1",
    vendorId: "v-1",
    headline: "Offer",
    subtitle: null,
    badgeText: null,
    callToActionText: null,
    imageKey: null,
    altText: null,
    imageNeedsReview: false,
    linkUrl: null,
    priority: 0,
    isActive: true,
    startsAt: null,
    endsAt: null,
    audienceSegment: "ALL",
    channel: "WEBSITE",
    createdAt: new Date("2026-12-01T00:00:00Z"),
    updatedAt: new Date("2026-12-01T00:00:00Z"),
    categoryId: null,
    bundleId: null,
    discountCodeId: null,
    productId: null,
    discountCode: null,
    ...overrides,
  };
}
