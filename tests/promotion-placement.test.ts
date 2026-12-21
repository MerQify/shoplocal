import { describe, expect, it } from "vitest";
import {
  daysLeft,
  ENDING_SOON_ISSUE_REASONS,
  endingSoonIssue,
  isNewPromotion,
  placementSummary,
  promotionPlacement,
  URGENCY_BADGES,
  urgencyTier,
  type EndingSoonIssue,
} from "@/lib/promotion-placement";
import type { PromotionRow } from "@/lib/repositories/promotions";
import { FIXTURE_NOW, flashRow, promotionRow } from "./fixtures/promotion-row";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const at = (hoursFromNow: number) => new Date(FIXTURE_NOW.getTime() + hoursFromNow * HOUR);
const atMs = (msFromNow: number) => new Date(FIXTURE_NOW.getTime() + msFromNow);

/** A coded row whose deal and code run between the given instants. */
function windowAt(
  startsAt: Date,
  endsAt: Date,
  code: Partial<NonNullable<PromotionRow["discountCode"]>> = {},
): PromotionRow {
  const base = flashRow();
  return flashRow({
    startsAt,
    endsAt,
    discountCode: { ...base.discountCode!, startsAt, endsAt, ...code },
  });
}

/** Hours from FIXTURE_NOW. */
const window = (
  fromHours: number,
  toHours: number,
  code: Partial<NonNullable<PromotionRow["discountCode"]>> = {},
) => windowAt(at(fromHours), at(toHours), code);

/** A deal that started 30 days ago (so it is never "Flash Deal!") and ends `msLeft` from now. */
const longDealEnding = (msLeft: number) => windowAt(at(-30 * 24), atMs(msLeft));

describe("endingSoonIssue (#1896 R1)", () => {
  it("a coded deal with fixed dates and a code inside it qualifies, however long it runs", () => {
    expect(endingSoonIssue(flashRow())).toBeNull();
    expect(endingSoonIssue(window(-24 * 60, 24 * 10))).toBeNull();
  });

  it("returns the first failing rule, in order", () => {
    expect(endingSoonIssue(promotionRow())).toBe("no-code");
    expect(endingSoonIssue(flashRow({ startsAt: null }))).toBe("no-dates");
    expect(endingSoonIssue(flashRow({ endsAt: null }))).toBe("no-dates");
    expect(endingSoonIssue(window(-1, 23, { endsAt: null }))).toBe("code-outlives-deal");
    expect(endingSoonIssue(window(-1, 23, { endsAt: at(24) }))).toBe("code-outlives-deal");
    expect(endingSoonIssue(window(-1, 23, { startsAt: at(0) }))).toBe("code-starts-late");
  });

  it("has a staff reason for every issue, and no 72-hour reason any more", () => {
    const issues: EndingSoonIssue[] = [
      "no-code",
      "no-dates",
      "code-outlives-deal",
      "code-starts-late",
    ];
    expect(Object.keys(ENDING_SOON_ISSUE_REASONS).sort()).toEqual([...issues].sort());
    expect(Object.values(ENDING_SOON_ISSUE_REASONS).join(" ")).not.toMatch(/72/);
  });
});

describe("daysLeft (#1896)", () => {
  it("rounds up to whole days", () => {
    expect(daysLeft(atMs(1), FIXTURE_NOW)).toBe(1);
    expect(daysLeft(atMs(DAY), FIXTURE_NOW)).toBe(1);
    expect(daysLeft(atMs(DAY + 1), FIXTURE_NOW)).toBe(2);
  });
});

describe("urgencyTier (#1896 R3)", () => {
  it.each([
    [1, "last-chance"],
    [DAY, "last-chance"],
    [DAY + 1, "hurry"],
    [3 * DAY, "hurry"],
    [3 * DAY + 1, "within-week"],
    [7 * DAY, "within-week"],
    [7 * DAY + 1, "dont-miss"],
    [14 * DAY, "dont-miss"],
    [14 * DAY + 1, null],
  ] as const)("%d ms left on a long deal is %s", (msLeft, tier) => {
    expect(urgencyTier(longDealEnding(msLeft), FIXTURE_NOW)).toBe(tier);
  });

  it("at 2 days left, a deal of at most 72 hours is a Flash Deal and a 73-hour one is not", () => {
    expect(urgencyTier(window(-24, 48), FIXTURE_NOW)).toBe("flash"); // 72 h in all
    expect(urgencyTier(window(-25, 48), FIXTURE_NOW)).toBe("hurry"); // 73 h in all
  });

  it("is null for a deal that has ended or fails a rule", () => {
    expect(urgencyTier(window(-48, 0), FIXTURE_NOW)).toBeNull();
    expect(urgencyTier(promotionRow({ endsAt: at(10) }), FIXTURE_NOW)).toBeNull();
    expect(urgencyTier(window(-1, 23, { endsAt: null }), FIXTURE_NOW)).toBeNull();
  });
});

describe("URGENCY_BADGES (#1896 R4)", () => {
  it("holds exactly the five labels and icons", () => {
    expect(URGENCY_BADGES).toEqual({
      "last-chance": { label: "Last Chance!", icon: "flame" },
      flash: { label: "Flash Deal!", icon: "lightning" },
      hurry: { label: "Hurry, Ends Soon!", icon: "lightning" },
      "within-week": { label: "Ends Within a Week!", icon: "clock" },
      "dont-miss": { label: "Don't Miss Out!", icon: "timer" },
    });
  });
});

describe("promotionPlacement (#1896 R5)", () => {
  it("is the panel exactly while the deal has a badge", () => {
    expect(promotionPlacement(flashRow(), FIXTURE_NOW)).toBe("widget");
    expect(promotionPlacement(longDealEnding(10 * DAY), FIXTURE_NOW)).toBe("widget");
    expect(promotionPlacement(longDealEnding(15 * DAY), FIXTURE_NOW)).toBe("carousel");
    expect(promotionPlacement(promotionRow(), FIXTURE_NOW)).toBe("carousel");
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

describe("placementSummary (#1896 R6)", () => {
  it("names the Ending Soon badge", () => {
    expect(placementSummary(flashRow(), FIXTURE_NOW)).toBe("Ending Soon · Last Chance!");
    expect(placementSummary(longDealEnding(10 * DAY), FIXTURE_NOW)).toBe(
      "Ending Soon · Don't Miss Out!",
    );
  });

  it("gives the reason a promotion is in the carousel", () => {
    expect(placementSummary(promotionRow(), FIXTURE_NOW)).toBe("Carousel · no discount code");
    expect(placementSummary(window(-1, 23, { startsAt: at(0) }), FIXTURE_NOW)).toBe(
      "Carousel · its code starts after the deal",
    );
  });

  it("says when a qualifying deal will join Ending Soon, in UK time", () => {
    // Ends 2027-01-09 12:00 UTC, so it joins at 2026-12-26 12:00 UTC (12:00 pm GMT).
    expect(placementSummary(window(-24, 20 * 24), FIXTURE_NOW)).toBe(
      "Carousel · moves to Ending Soon on Sat 26 Dec, 12:00 pm",
    );
  });
});
