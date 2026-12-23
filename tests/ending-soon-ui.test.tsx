// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { UrgencyBadge } from "@/components/promotions/UrgencyBadge";
import { EndingSoonRow } from "@/components/promotions/EndingSoonRow";
import { AllDealsSection } from "@/components/promotions/AllDealsSection";
import { PromotionHero } from "@/components/layout/PromotionHero";
import { URGENCY_BADGES, type UrgencyTier } from "@/lib/promotion-placement";
import type { DealCard, WidgetPromotion } from "@/lib/promotion-widget";
import { promotionRow } from "./fixtures/promotion-row";

/** #1896 R11, R14, R23, R25 — the badge, the Shop page's two sections and the More Deals card. */
afterEach(cleanup);

function deal(id: string, urgency: UrgencyTier | null, extra: Partial<DealCard> = {}): DealCard {
  return {
    id,
    headline: `Deal ${id}`,
    subtitle: null,
    badgeText: null,
    ctaLabel: "Shop now",
    href: `/products/${id}`,
    imageUrl: null,
    altText: null,
    addMoreLabel: null,
    excludesOffers: false,
    urgency,
    urgencyLabel: urgency ? URGENCY_BADGES[urgency].label : null,
    endsLabel: urgency ? "Ends Tue 22 Dec, 11:59 pm" : "",
    fingerprint: "00000000",
    ...extra,
  };
}

describe("UrgencyBadge (R11)", () => {
  it.each(Object.keys(URGENCY_BADGES) as UrgencyTier[])("renders %s with its label", (tier) => {
    const { container } = render(<UrgencyBadge tier={tier} />);
    const badge = container.querySelector(`[data-urgency="${tier}"]`);
    expect(badge?.textContent).toBe(URGENCY_BADGES[tier].label);
    expect(badge?.className).toMatch(/bg-urgency-(red|yellow|orange|purple)/);
    expect(badge?.className).not.toMatch(/#[0-9a-f]{3,6}/i);
  });
});

describe("EndingSoonRow (R14)", () => {
  it("renders nothing with no deals", () => {
    const { container } = render(<EndingSoonRow deals={[]} bonus={null} />);
    expect(container.innerHTML).toBe("");
  });

  it("shows the deals in order with badge, end time and link", () => {
    const deals = [deal("a", "last-chance"), deal("b", "dont-miss")] as WidgetPromotion[];
    const { container } = render(<EndingSoonRow deals={deals} bonus={null} />);
    const section = container.querySelector<HTMLElement>("[data-ending-soon]")!;
    expect(within(section).getAllByRole("heading", { level: 2 })[0].textContent).toBe(
      "Ending Soon",
    );
    const cards = section.querySelectorAll<HTMLElement>("[data-deal-card]");
    expect([...cards].map((c) => c.querySelector("h3")?.textContent)).toEqual(["Deal a", "Deal b"]);
    expect(cards[0].querySelector('[data-urgency="last-chance"]')).not.toBeNull();
    expect(cards[0].textContent).toContain("Ends Tue 22 Dec, 11:59 pm");
    // #1904 — the title and the button both link to the deal (the title also opens Quick View).
    for (const link of within(cards[0] as HTMLElement).getAllByRole("link")) {
      expect(link.getAttribute("href")).toBe("/products/a");
    }
  });
});

describe("AllDealsSection (R25)", () => {
  it("renders nothing with no deals", () => {
    const { container } = render(<AllDealsSection deals={[]} density="STANDARD" />);
    expect(container.innerHTML).toBe("");
  });

  it("is the #all-deals target, badges only Ending Soon deals, and keeps the order", () => {
    render(
      <AllDealsSection
        deals={[deal("late", "dont-miss"), deal("carousel", null)]}
        density="STANDARD"
      />,
    );
    const section = document.getElementById("all-deals")!;
    expect(section.hasAttribute("data-all-deals")).toBe(true);
    expect(section.className).toContain("scroll-mt-24");
    expect(within(section).getByRole("heading", { level: 2 }).textContent).toBe("All deals");
    const cards = section.querySelectorAll("[data-deal-card]");
    expect(cards).toHaveLength(2);
    expect(cards[0].querySelector("[data-urgency]")).not.toBeNull();
    expect(cards[1].querySelector("[data-urgency]")).toBeNull();
    expect(cards[1].textContent).not.toContain("Ends");
  });
});

describe("PromotionHero More Deals card (R23)", () => {
  it("ends the carousel with a More Deals slide linking to All deals", () => {
    const rows = [
      promotionRow({ id: "a", headline: "A" }),
      promotionRow({ id: "b", headline: "B" }),
    ];
    const { container } = render(<PromotionHero promotions={rows} cdnBaseUrl={null} />);
    const slides = container.querySelectorAll("[aria-roledescription='slide']");
    expect(slides).toHaveLength(3);
    const last = slides[2];
    expect(last.hasAttribute("data-more-deals")).toBe(true);
    expect(last.getAttribute("aria-label")).toBe("3 of 3");
    expect(last.textContent).toContain("More Deals");
    expect(last.textContent).toContain("See every offer, including deals ending soon");
    const link = last.querySelector("a")!;
    expect(link.textContent).toContain("See all deals");
    expect(link.getAttribute("href")).toBe("/categories#all-deals");
    expect(screen.getByRole("button", { name: "Go to More Deals" })).toBeTruthy();
  });

  it("shows no carousel and no card with no promotions", () => {
    const { container } = render(<PromotionHero promotions={[]} cdnBaseUrl={null} />);
    expect(container.querySelector("[data-more-deals]")).toBeNull();
  });
});
