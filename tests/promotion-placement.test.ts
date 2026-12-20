import { describe, expect, it } from "vitest";
import {
  dealKind,
  FLASH_DEAL_ISSUE_REASONS,
  flashDealIssue,
  isNewPromotion,
  placementSummary,
  promotionPlacement,
  type FlashDealIssue,
} from "@/lib/promotion-placement";
import type { PromotionRow } from "@/lib/repositories/promotions";
import { FIXTURE_NOW, flashRow, promotionRow } from "./fixtures/promotion-row";

const HOUR = 60 * 60 * 1000;
const at = (hoursFromNow: number) => new Date(FIXTURE_NOW.getTime() + hoursFromNow * HOUR);

/** A flash row whose deal and code run between the given offsets (hours from FIXTURE_NOW). */
function window(
  fromHours: number,
  toHours: number,
  code: Partial<NonNullable<PromotionRow["discountCode"]>> = {},
): PromotionRow {
  const base = flashRow();
  return flashRow({
    startsAt: at(fromHours),
    endsAt: at(toHours),
    discountCode: {
      ...base.discountCode!,
      startsAt: at(fromHours),
      endsAt: at(toHours),
      ...code,
    },
  });
}

describe("flashDealIssue (#1872 R1)", () => {
  it("a coded deal of at most 72 hours, with a code inside it, qualifies", () => {
    expect(flashDealIssue(flashRow())).toBeNull();
  });

  it.each<[string, PromotionRow, FlashDealIssue]>([
    ["no code id", flashRow({ discountCodeId: null }), "no-code"],
    ["no joined code", flashRow({ discountCode: null }), "no-code"],
    ["no start", flashRow({ startsAt: null }), "no-dates"],
    ["no end", flashRow({ endsAt: null }), "no-dates"],
    ["a code with no end", window(-1, 23, { endsAt: null }), "code-outlives-deal"],
    ["a code that ends after the deal", window(-1, 23, { endsAt: at(24) }), "code-outlives-deal"],
    ["a code that starts after the deal", window(-1, 23, { startsAt: at(0) }), "code-starts-late"],
    ["a deal longer than 72 hours", window(-1, 72), "too-long"],
  ])("%s → %s", (_label, row, expected) => {
    expect(flashDealIssue(row)).toBe(expected);
  });

  it("reports the first unmet rule when several apply", () => {
    expect(flashDealIssue(flashRow({ discountCodeId: null, startsAt: null }))).toBe("no-code");
    expect(flashDealIssue(window(-1, 200, { endsAt: null }))).toBe("code-outlives-deal");
    expect(flashDealIssue(window(-1, 200, { startsAt: at(0) }))).toBe("code-starts-late");
  });

  it("exactly 72 hours qualifies; 72 hours and 1 ms does not", () => {
    expect(flashDealIssue(window(0, 72))).toBeNull();
    const over = window(0, 72);
    over.endsAt = new Date(over.endsAt!.getTime() + 1);
    over.discountCode!.endsAt = over.endsAt;
    expect(flashDealIssue(over)).toBe("too-long");
  });

  it("a code ending exactly when the deal ends qualifies", () => {
    expect(flashDealIssue(window(-1, 23, { endsAt: at(23) }))).toBeNull();
  });

  it.each([
    ["store-wide", {}],
    ["department", { categoryId: "c" }],
    ["product", { productId: "p" }],
    ["bundle", { bundleId: "b" }],
  ] as const)("a %s deal can qualify: the target plays no part", (_label, target) => {
    expect(flashDealIssue(flashRow(target))).toBeNull();
    expect(promotionPlacement(flashRow(target), FIXTURE_NOW)).toBe("widget");
  });
});

describe("dealKind and promotionPlacement (#1872 R1)", () => {
  it("a Flash Deal is 'flash' and goes to the panel", () => {
    expect(dealKind(flashRow(), FIXTURE_NOW)).toBe("flash");
  });

  it("a 7-day deal: carousel, then 'ending-soon' for its final 72 hours, then carousel again", () => {
    const week = window(-100, 68); // ends 68 h from now, so its final 72 h began 4 h ago
    expect(dealKind(week, at(-4.001))).toBeNull();
    expect(promotionPlacement(week, at(-4.001))).toBe("carousel");
    expect(dealKind(week, at(-4))).toBe("ending-soon");
    expect(promotionPlacement(week, at(-4))).toBe("widget");
    expect(dealKind(week, at(67.9))).toBe("ending-soon");
    expect(dealKind(week, at(68))).toBeNull();
    expect(promotionPlacement(week, at(68))).toBe("carousel");
  });

  it("a long deal whose code outlives it is never 'ending-soon'", () => {
    const week = window(-100, 68, { endsAt: at(200) });
    expect(dealKind(week, at(0))).toBeNull();
    expect(dealKind(week, at(60))).toBeNull();
  });

  it("a promotion with no code is always carousel", () => {
    expect(promotionPlacement(promotionRow(), FIXTURE_NOW)).toBe("carousel");
  });
});

describe("FLASH_DEAL_ISSUE_REASONS (#1872 R29)", () => {
  it("has a plain-words reason for every issue", () => {
    const issues: FlashDealIssue[] = [
      "no-code",
      "no-dates",
      "code-outlives-deal",
      "code-starts-late",
      "too-long",
    ];
    expect(Object.keys(FLASH_DEAL_ISSUE_REASONS).sort()).toEqual([...issues].sort());
    for (const issue of issues) expect(FLASH_DEAL_ISSUE_REASONS[issue]).toMatch(/\w/);
  });
});

describe("isNewPromotion (#1872 R30)", () => {
  it("is true from the start until just under 3 days after it", () => {
    expect(isNewPromotion(promotionRow({ startsAt: at(0) }), FIXTURE_NOW)).toBe(true);
    expect(isNewPromotion(promotionRow({ startsAt: at(-71.9) }), FIXTURE_NOW)).toBe(true);
    expect(isNewPromotion(promotionRow({ startsAt: at(-72) }), FIXTURE_NOW)).toBe(false);
  });

  it("is false for a start in the future", () => {
    expect(isNewPromotion(promotionRow({ startsAt: at(1) }), FIXTURE_NOW)).toBe(false);
  });

  it("falls back to createdAt when there is no start date", () => {
    expect(isNewPromotion(promotionRow({ startsAt: null, createdAt: at(-24) }), FIXTURE_NOW)).toBe(
      true,
    );
    expect(isNewPromotion(promotionRow({ startsAt: null, createdAt: at(-96) }), FIXTURE_NOW)).toBe(
      false,
    );
  });
});

describe("placementSummary (#1872 R29)", () => {
  it("names a Flash Deal and an Ending soon deal", () => {
    expect(placementSummary(flashRow(), FIXTURE_NOW)).toBe("Flash Deal");
    expect(placementSummary(window(-100, 48), FIXTURE_NOW)).toBe("Flash Deals panel · Ending soon");
  });

  it("gives the reason a promotion is in the carousel", () => {
    expect(placementSummary(promotionRow(), FIXTURE_NOW)).toBe("Carousel · no discount code");
    expect(placementSummary(window(-1, 23, { startsAt: at(0) }), FIXTURE_NOW)).toBe(
      "Carousel · its code starts after the deal",
    );
  });

  it("says when a long deal will join the panel, in UK time", () => {
    // Ends 2026-12-27 12:00 UTC, so it joins at 2026-12-24 12:00 UTC (12:00 pm GMT).
    expect(placementSummary(window(-24, 168), FIXTURE_NOW)).toBe(
      "Carousel · runs longer than 72 hours; moves to Flash Deals as Ending soon on Thu 24 Dec, 12:00 pm",
    );
  });

  it("an ended long deal gives only the reason", () => {
    expect(placementSummary(window(-200, -1), FIXTURE_NOW)).toBe(
      "Carousel · runs longer than 72 hours",
    );
  });
});
