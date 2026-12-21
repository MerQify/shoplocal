// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { PromotionHero } from "@/components/layout/PromotionHero";
import { flashRow, promotionRow } from "./fixtures/promotion-row";

const flashCode = () => flashRow().discountCode!;

/**
 * #1872 R30 — the carousel shows a "New" badge only on the slides the page names. The page decides
 * at request time; the carousel reads no clock, so server and client render the same.
 */
afterEach(cleanup);

const rows = [
  promotionRow({ id: "fresh", headline: "Fresh offer" }),
  promotionRow({ id: "older", headline: "Older offer" }),
];

/** The carousel slide (`aria-roledescription="slide"`) holding this headline. */
function slide(headline: string): HTMLElement {
  const el = screen
    .getAllByText(headline)[0]
    .closest<HTMLElement>("[aria-roledescription='slide']");
  if (!el) throw new Error(`no slide for ${headline}`);
  return el;
}

describe("PromotionHero New badge (#1872 R30)", () => {
  it("badges only the ids passed in", () => {
    render(<PromotionHero promotions={rows} cdnBaseUrl={null} newPromotionIds={["fresh"]} />);
    expect(screen.getAllByText("New")).toHaveLength(1);
    expect(within(slide("Fresh offer")).getByText("New")).toBeTruthy();
    expect(within(slide("Older offer")).queryByText("New")).toBeNull();
  });

  it("badges nothing by default", () => {
    render(<PromotionHero promotions={rows} cdnBaseUrl={null} />);
    expect(screen.queryByText("New")).toBeNull();
  });
});

describe("PromotionHero excludes-offers note (#1889 R11)", () => {
  const NOTE = "Excludes items already on offer and bundles.";
  const withKind = (id: string, kind: "PERCENTAGE" | "FIXED_AMOUNT" | "FREE_DELIVERY" | null) => {
    const row = promotionRow({ id, headline: `Offer ${id}` });
    return {
      ...row,
      discountCode: kind === null ? null : { ...(row.discountCode ?? flashCode()), kind },
    };
  };

  it("shows the note under a percentage or fixed-amount code only", () => {
    render(
      <PromotionHero
        promotions={[
          withKind("pct", "PERCENTAGE"),
          withKind("fix", "FIXED_AMOUNT"),
          withKind("free", "FREE_DELIVERY"),
          withKind("none", null),
        ]}
        cdnBaseUrl={null}
      />,
    );
    expect(within(slide("Offer pct")).getByText(NOTE)).toBeTruthy();
    expect(within(slide("Offer fix")).getByText(NOTE)).toBeTruthy();
    expect(within(slide("Offer free")).queryByText(NOTE)).toBeNull();
    expect(within(slide("Offer none")).queryByText(NOTE)).toBeNull();
  });
});
