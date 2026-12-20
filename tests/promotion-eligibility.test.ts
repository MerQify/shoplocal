import { describe, expect, it } from "vitest";
import {
  isPromotionEligible,
  rankWidgetPromotions,
  selectCarouselPromotions,
  type CustomerStatus,
} from "@/lib/promotion-eligibility";
import type { AudienceSegment, PromotionChannel } from "@/lib/repositories/promotions";
import { promotionRow } from "./fixtures/promotion-row";

const UNKNOWN: CustomerStatus = { known: false };
const NEW: CustomerStatus = { known: true, hasCompletedOrder: false, loyaltyMember: false };
const NEW_LOYAL: CustomerStatus = { known: true, hasCompletedOrder: false, loyaltyMember: true };
const RETURNING: CustomerStatus = { known: true, hasCompletedOrder: true, loyaltyMember: false };
const LOYAL: CustomerStatus = { known: true, hasCompletedOrder: true, loyaltyMember: true };

const NO_BASKET = { categoryIds: new Set<string>(), subtotalPence: 0 };

describe("isPromotionEligible (#1872 R2)", () => {
  const table: [AudienceSegment, CustomerStatus, boolean][] = [
    ["ALL", UNKNOWN, true],
    ["ALL", NEW, true],
    ["ALL", RETURNING, true],
    ["ALL", LOYAL, true],
    ["NEW_CUSTOMER", UNKNOWN, false],
    ["NEW_CUSTOMER", NEW, true],
    ["NEW_CUSTOMER", NEW_LOYAL, true],
    ["NEW_CUSTOMER", RETURNING, false],
    ["NEW_CUSTOMER", LOYAL, false],
    ["RETURNING_CUSTOMER", UNKNOWN, false],
    ["RETURNING_CUSTOMER", NEW, false],
    ["RETURNING_CUSTOMER", RETURNING, true],
    ["RETURNING_CUSTOMER", LOYAL, true],
    ["LOYALTY_MEMBER", UNKNOWN, false],
    ["LOYALTY_MEMBER", NEW, false],
    ["LOYALTY_MEMBER", NEW_LOYAL, true],
    ["LOYALTY_MEMBER", RETURNING, false],
    ["LOYALTY_MEMBER", LOYAL, true],
  ];
  it.each(table)("%s for %j is %s", (audienceSegment, status, expected) => {
    expect(isPromotionEligible({ channel: "WEBSITE", audienceSegment }, status)).toBe(expected);
  });

  it("an unknown visitor is eligible for ALL only", () => {
    const segments: AudienceSegment[] = [
      "ALL",
      "NEW_CUSTOMER",
      "RETURNING_CUSTOMER",
      "LOYALTY_MEMBER",
    ];
    expect(
      segments.filter((s) =>
        isPromotionEligible({ channel: "WEBSITE", audienceSegment: s }, UNKNOWN),
      ),
    ).toEqual(["ALL"]);
  });

  it.each(["WHATSAPP", "FACEBOOK", "INSTAGRAM"] as PromotionChannel[])(
    "a %s promotion is ineligible for every status",
    (channel) => {
      for (const status of [UNKNOWN, NEW, NEW_LOYAL, RETURNING, LOYAL]) {
        expect(isPromotionEligible({ channel, audienceSegment: "ALL" }, status)).toBe(false);
      }
    },
  );
});

describe("rankWidgetPromotions (#1872 R5)", () => {
  it("keeps only widget-placed, eligible rows", () => {
    const rows = [
      promotionRow({ id: "store-wide" }),
      promotionRow({ id: "product", productId: "p" }),
      promotionRow({ id: "dept-no-code", categoryId: "c" }),
      promotionRow({ id: "dept-code", categoryId: "c", discountCodeId: "dc" }),
      promotionRow({ id: "whatsapp", channel: "WHATSAPP" }),
      promotionRow({ id: "new-only", audienceSegment: "NEW_CUSTOMER" }),
    ];
    expect(rankWidgetPromotions(rows, UNKNOWN, NO_BASKET).map((r) => r.id)).toEqual([
      "store-wide",
      "dept-code",
    ]);
  });

  it("audience beats priority: a priority-1 NEW_CUSTOMER ranks above a priority-9 ALL", () => {
    const rows = [
      promotionRow({ id: "all-9", priority: 9 }),
      promotionRow({ id: "new-1", priority: 1, audienceSegment: "NEW_CUSTOMER" }),
    ];
    expect(rankWidgetPromotions(rows, NEW, NO_BASKET).map((r) => r.id)).toEqual(["new-1", "all-9"]);
  });

  it("audience relevance beats basket relevance", () => {
    const rows = [
      promotionRow({ id: "basket", categoryId: "c", discountCodeId: "dc", priority: 9 }),
      promotionRow({ id: "segment", audienceSegment: "RETURNING_CUSTOMER" }),
    ];
    const basket = { categoryIds: new Set(["c"]), subtotalPence: 0 };
    expect(rankWidgetPromotions(rows, RETURNING, basket).map((r) => r.id)).toEqual([
      "segment",
      "basket",
    ]);
  });

  it("basket relevance beats priority", () => {
    const rows = [
      promotionRow({ id: "high", priority: 9 }),
      promotionRow({ id: "in-basket", categoryId: "c", discountCodeId: "dc", priority: 1 }),
    ];
    const basket = { categoryIds: new Set(["c"]), subtotalPence: 0 };
    expect(rankWidgetPromotions(rows, UNKNOWN, basket).map((r) => r.id)).toEqual([
      "in-basket",
      "high",
    ]);
  });

  it("priority beats age, and the newest wins a priority tie", () => {
    const rows = [
      promotionRow({ id: "old-high", priority: 5, createdAt: new Date("2026-01-01") }),
      promotionRow({ id: "new-low", priority: 1, createdAt: new Date("2026-12-01") }),
      promotionRow({ id: "new-high", priority: 5, createdAt: new Date("2026-06-01") }),
    ];
    expect(rankWidgetPromotions(rows, UNKNOWN, NO_BASKET).map((r) => r.id)).toEqual([
      "new-high",
      "old-high",
      "new-low",
    ]);
  });

  it("returns at most 4 by default", () => {
    const rows = Array.from({ length: 7 }, (_, i) => promotionRow({ id: `p${i}`, priority: i }));
    expect(rankWidgetPromotions(rows, UNKNOWN, NO_BASKET)).toHaveLength(4);
    expect(rankWidgetPromotions(rows, UNKNOWN, NO_BASKET, 2)).toHaveLength(2);
  });
});

describe("selectCarouselPromotions (#1872 R7)", () => {
  it("drops widget-placed and ineligible rows and keeps the input order", () => {
    const rows = [
      promotionRow({ id: "bundle", bundleId: "b", priority: 1 }),
      promotionRow({ id: "store-wide" }),
      promotionRow({ id: "product-new", productId: "p", audienceSegment: "NEW_CUSTOMER" }),
      promotionRow({ id: "dept", categoryId: "c", priority: 9 }),
      promotionRow({ id: "dept-code", categoryId: "c", discountCodeId: "dc" }),
      promotionRow({ id: "whatsapp", productId: "p3", channel: "WHATSAPP" }),
      promotionRow({ id: "product", productId: "p2" }),
    ];
    expect(selectCarouselPromotions(rows, UNKNOWN).map((r) => r.id)).toEqual([
      "bundle",
      "dept",
      "product",
    ]);
    expect(selectCarouselPromotions(rows, NEW).map((r) => r.id)).toEqual([
      "bundle",
      "product-new",
      "dept",
      "product",
    ]);
  });
});
