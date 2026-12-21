import { describe, expect, it } from "vitest";
import {
  isPromotionEligible,
  rankWidgetPromotions,
  selectCarouselPromotions,
  type CustomerStatus,
} from "@/lib/promotion-eligibility";
import type { AudienceSegment, PromotionChannel } from "@/lib/repositories/promotions";
import { FIXTURE_NOW, flashRow, promotionRow } from "./fixtures/promotion-row";

const UNKNOWN: CustomerStatus = { known: false };
const NEW: CustomerStatus = { known: true, hasCompletedOrder: false, loyaltyMember: false };
const NEW_LOYAL: CustomerStatus = { known: true, hasCompletedOrder: false, loyaltyMember: true };
const RETURNING: CustomerStatus = { known: true, hasCompletedOrder: true, loyaltyMember: false };
const LOYAL: CustomerStatus = { known: true, hasCompletedOrder: true, loyaltyMember: true };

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

const DAY = 24 * 60 * 60 * 1000;
/** A qualifying deal ending `days` after FIXTURE_NOW (started a month ago, code inside it). */
function endingIn(days: number, overrides: Parameters<typeof flashRow>[0] = {}) {
  const startsAt = new Date(FIXTURE_NOW.getTime() - 30 * DAY);
  const endsAt = new Date(FIXTURE_NOW.getTime() + days * DAY);
  const base = flashRow();
  return flashRow({
    startsAt,
    endsAt,
    discountCode: { ...base.discountCode!, startsAt, endsAt },
    ...overrides,
  });
}

describe("rankWidgetPromotions (#1896 R7)", () => {
  it("keeps only eligible Ending Soon deals (any target)", () => {
    const rows = [
      flashRow({ id: "store-wide" }),
      flashRow({ id: "product", productId: "p" }),
      promotionRow({ id: "dept-no-code", categoryId: "c" }),
      flashRow({ id: "dept-code", categoryId: "c" }),
      flashRow({ id: "whatsapp", channel: "WHATSAPP" }),
      flashRow({ id: "new-only", audienceSegment: "NEW_CUSTOMER" }),
      endingIn(20, { id: "too-far" }),
    ];
    expect(
      rankWidgetPromotions(rows, UNKNOWN, FIXTURE_NOW, 20)
        .map((r) => r.id)
        .sort(),
    ).toEqual(["dept-code", "product", "store-wide"]);
  });

  it("orders soonest end first, whatever the audience or priority", () => {
    const rows = [
      endingIn(5, { id: "+5d", priority: 9 }),
      endingIn(1, { id: "+1d" }),
      endingIn(10, { id: "+10d", audienceSegment: "NEW_CUSTOMER", priority: 9 }),
      endingIn(3, { id: "returning-only", audienceSegment: "RETURNING_CUSTOMER" }),
    ];
    expect(rankWidgetPromotions(rows, NEW, FIXTURE_NOW, 20).map((r) => r.id)).toEqual([
      "+1d",
      "+5d",
      "+10d",
    ]);
  });

  it("breaks an equal end by priority, then newest", () => {
    const rows = [
      endingIn(2, { id: "old-high", priority: 5, createdAt: new Date("2026-01-01") }),
      endingIn(2, { id: "new-low", priority: 1, createdAt: new Date("2026-12-01") }),
      endingIn(2, { id: "new-high", priority: 5, createdAt: new Date("2026-06-01") }),
    ];
    expect(rankWidgetPromotions(rows, UNKNOWN, FIXTURE_NOW, 20).map((r) => r.id)).toEqual([
      "new-high",
      "old-high",
      "new-low",
    ]);
  });

  it("returns at most `limit`, the soonest ones", () => {
    const rows = [
      endingIn(5, { id: "+5d" }),
      endingIn(1, { id: "+1d" }),
      endingIn(10, { id: "+10d" }),
    ];
    expect(rankWidgetPromotions(rows, UNKNOWN, FIXTURE_NOW, 2).map((r) => r.id)).toEqual([
      "+1d",
      "+5d",
    ]);
    const many = Array.from({ length: 10 }, (_, i) => endingIn(i + 1, { id: `d${i}` }));
    expect(rankWidgetPromotions(many, UNKNOWN, FIXTURE_NOW, 20)).toHaveLength(10);
  });
});

describe("selectCarouselPromotions (#1872 R7)", () => {
  it("drops Ending Soon deals and ineligible rows and keeps the input order", () => {
    const rows = [
      promotionRow({ id: "bundle", bundleId: "b", priority: 1 }),
      flashRow({ id: "flash-store-wide" }),
      promotionRow({ id: "product-new", productId: "p", audienceSegment: "NEW_CUSTOMER" }),
      promotionRow({ id: "store-wide-no-code" }),
      flashRow({ id: "flash-product", productId: "p4" }),
      promotionRow({ id: "whatsapp", productId: "p3", channel: "WHATSAPP" }),
      promotionRow({ id: "product", productId: "p2" }),
    ];
    expect(selectCarouselPromotions(rows, UNKNOWN, FIXTURE_NOW).map((r) => r.id)).toEqual([
      "bundle",
      "store-wide-no-code",
      "product",
    ]);
    expect(selectCarouselPromotions(rows, NEW, FIXTURE_NOW).map((r) => r.id)).toEqual([
      "bundle",
      "product-new",
      "store-wide-no-code",
      "product",
    ]);
  });

  it("a deal leaves the carousel when its last 14 days begin (#1896)", () => {
    const deal = endingIn(15, { id: "month" });
    expect(selectCarouselPromotions([deal], UNKNOWN, FIXTURE_NOW).map((r) => r.id)).toEqual([
      "month",
    ]);
    const later = new Date(FIXTURE_NOW.getTime() + 1.5 * DAY);
    expect(selectCarouselPromotions([deal], UNKNOWN, later)).toEqual([]);
  });
});
