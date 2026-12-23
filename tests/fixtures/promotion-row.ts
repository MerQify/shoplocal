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

/** The instant the Flash Deal fixtures are judged at (#1872 R1). */
export const FIXTURE_NOW = new Date("2026-12-20T12:00:00Z");

const HOUR = 60 * 60 * 1000;

/**
 * A promotion that is a Flash Deal at `FIXTURE_NOW`: a code, and a deal and code that both run from
 * an hour before to 23 hours after it. Override what a case needs.
 */
export function flashRow(overrides: Partial<PromotionRow> = {}): PromotionRow {
  const startsAt = new Date(FIXTURE_NOW.getTime() - HOUR);
  const endsAt = new Date(FIXTURE_NOW.getTime() + 23 * HOUR);
  return promotionRow({
    discountCodeId: "dc-flash",
    startsAt,
    endsAt,
    discountCode: {
      id: "dc-flash",
      code: "FLASH10",
      kind: "PERCENTAGE",
      value: 1000,
      minSubtotalPence: 0,
      startsAt,
      endsAt,
      isActive: true,
      remainingRedemptions: null,
    },
    ...overrides,
  });
}
