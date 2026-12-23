// @vitest-environment jsdom
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QuickViewProvider } from "@/components/product/quick-view-context";
import { PromotionWidget } from "@/components/promotions/PromotionWidget";
import { EndingSoonRow } from "@/components/promotions/EndingSoonRow";
import { LoyaltyRatesCard } from "@/components/rewards/LoyaltyRatesCard";
import { RewardsLauncher } from "@/components/rewards/RewardsLauncher";
import { DEAL_BUTTON_CLASSES } from "@/lib/deal-button";
import {
  bonusEndsAt,
  bonusUrgencyTier,
  festiveBonusCard,
  type FestiveBonusCard,
  type FestiveBonusInput,
} from "@/lib/festive-bonus";
import { fnv1aHex, promotionFingerprint } from "@/lib/promotion-fingerprint";
import { OPEN_REWARDS_EVENT, openRewardsPanel } from "@/lib/rewards-events";
import type { LoyaltyRatesData, LoyaltyTier } from "@/lib/loyalty";
import type { WidgetPromotion } from "@/lib/promotion-widget";
import type { RewardsData } from "@/components/rewards/RewardsPanel";
import { FIXTURE_NOW, flashRow } from "./fixtures/promotion-row";

/**
 * #1910 — the festive bonus card in Ending Soon (R1-R9) and the off-season rewards card (R10).
 * The service runs for real over a fake database, as in `tests/promotion-widget-route.test.ts`.
 */
const state = vi.hoisted(() => ({
  rows: [] as unknown[],
  loyaltyEnabled: true,
  tiers: [] as unknown[],
  periods: [] as unknown[],
  throwOnPeriods: false,
}));

const prisma = {
  promotion: { findMany: vi.fn(async () => state.rows) },
  product: { findMany: vi.fn(async () => []) },
  order: { findFirst: vi.fn(async () => null) },
  loyaltyAccount: { findUnique: vi.fn(async () => null) },
  vendorConfig: {
    findUnique: vi.fn(async () => ({
      loyaltyEnabled: state.loyaltyEnabled,
      pointsPerPoundEarned: 1,
      pencePerPointRedeemed: 1,
      minRedeemPoints: 100,
      tierWindowDays: 30,
      pointsExpiryMonths: null,
    })),
  },
  vendorLoyaltyTier: { findMany: vi.fn(async () => state.tiers) },
  loyaltyBonusPeriod: {
    findMany: vi.fn(async () => {
      if (state.throwOnPeriods) throw new Error("db down");
      return state.periods;
    }),
  },
};

vi.mock("@/lib/db", () => ({ getPrisma: () => prisma, getPrismaWs: () => prisma }));
vi.mock("@/lib/tenant", () => ({ getCurrentVendorIdOrNull: async () => "v-1" }));
vi.mock("@/lib/config", () => ({ getEnv: () => ({ CDN_BASE_URL: "https://cdn.example" }) }));
vi.mock("@/lib/vendor-service", () => ({
  getCurrentVendorProfile: async () => ({ endingSoonMaxDeals: 1 }),
}));
vi.mock("@/lib/cart-identity", () => ({
  getCartIdentity: async () => ({ userId: null, guestToken: null }),
}));
vi.mock("@/lib/cart-service", () => ({
  getCartRepository: () => ({ getSummary: async () => ({ lines: [], subtotalPence: 0 }) }),
}));
vi.mock("@/lib/repositories/discounts", () => ({ loadCodeEligibility: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/",
}));

const { getAllDealsForVisitor, getWidgetPromotionsForVisitor } =
  await import("@/lib/promotion-widget-service");

const TIERS: LoyaltyTier[] = [
  { key: "GOLD", name: "Gold", thresholdPence: 10000, multiplierBps: 15000 },
  { key: "SILVER", name: "Silver", thresholdPence: 5000, multiplierBps: 12500 },
];
const CHRISTMAS = {
  id: "p1",
  name: "Christmas",
  startDay: "2026-12-01",
  endDay: "2027-01-06",
  imageKey: null as string | null,
  imageNeedsReview: false,
};
// 22 Dec 2026, 12:00 UK (GMT).
const NOW = new Date("2026-12-22T12:00:00Z");

const input = (over: Partial<FestiveBonusInput> = {}): FestiveBonusInput => ({
  loyaltyEnabled: true,
  pointsPerPoundEarned: 1,
  tiers: TIERS,
  periods: [CHRISTMAS],
  now: NOW,
  cdnBaseUrl: null,
  ...over,
});

const storedPeriod = (p: typeof CHRISTMAS) => ({
  id: p.id,
  name: p.name,
  startDate: new Date(`${p.startDay}T00:00:00Z`),
  endDate: new Date(`${p.endDay}T00:00:00Z`),
  imageKey: p.imageKey,
  imageNeedsReview: p.imageNeedsReview,
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("festiveBonusCard (R1)", () => {
  it("builds the card from the store's own settings", () => {
    const card = festiveBonusCard(input())!;
    expect(card).toMatchObject({
      id: "bonus-p1",
      headline: "Christmas bonus",
      tierLines: [
        "Silver: 1.25 points per £1 on orders of £50.00 or more.",
        "Gold: 1.5 points per £1 on orders of £100.00 or more.",
      ],
      endsLabel: "Ends Wed 6 Jan",
      // 22 Dec 12:00 leaves 15.5 days, so no badge yet (R2).
      urgency: null,
      urgencyLabel: null,
    });
    expect(card.fingerprint).toMatch(/^[0-9a-f]{8}$/);
    expect(festiveBonusCard(input({ now: new Date("2026-12-28T12:00:00Z") }))).toMatchObject({
      urgency: "dont-miss",
      urgencyLabel: "Don't Miss Out!",
    });
  });

  it.each([
    ["loyalty is off", { loyaltyEnabled: false }],
    ["the store has no tiers", { tiers: [] }],
    [
      "no tier beats 1×",
      { tiers: [{ key: "S", name: "Silver", thresholdPence: 5000, multiplierBps: 10000 }] },
    ],
    ["no period is set", { periods: [] }],
    ["the period has not started", { now: new Date("2026-11-30T12:00:00Z") }],
    ["the period is over", { now: new Date("2027-01-07T00:00:00Z") }],
  ])("is null when %s", (_label, over) => {
    expect(festiveBonusCard(input(over as Partial<FestiveBonusInput>))).toBeNull();
  });

  it("uses the store's base rate, and lists only tiers above 1×", () => {
    const card = festiveBonusCard(
      input({
        pointsPerPoundEarned: 2,
        tiers: [
          ...TIERS,
          { key: "BRONZE", name: "Bronze", thresholdPence: 2000, multiplierBps: 10000 },
        ],
      }),
    )!;
    expect(card.tierLines).toEqual([
      "Silver: 2.5 points per £1 on orders of £50.00 or more.",
      "Gold: 3 points per £1 on orders of £100.00 or more.",
    ]);
  });

  it("changes its fingerprint on a rate or date edit, not otherwise", () => {
    const base = festiveBonusCard(input())!.fingerprint;
    expect(festiveBonusCard(input())!.fingerprint).toBe(base);
    expect(festiveBonusCard(input({ now: new Date("2026-12-23T12:00:00Z") }))!.fingerprint).toBe(
      base,
    );
    expect(
      festiveBonusCard(input({ tiers: [{ ...TIERS[0], multiplierBps: 20000 }, TIERS[1]] }))!
        .fingerprint,
    ).not.toBe(base);
    expect(
      festiveBonusCard(input({ periods: [{ ...CHRISTMAS, endDay: "2027-01-05" }] }))!.fingerprint,
    ).not.toBe(base);
  });
});

describe("bonusUrgencyTier (R2)", () => {
  it("ends at UK midnight after the last day", () => {
    expect(bonusEndsAt("2027-01-06")?.toISOString()).toBe("2027-01-07T00:00:00.000Z");
    // BST: UK midnight is 23:00 UTC.
    expect(bonusEndsAt("2026-06-30")?.toISOString()).toBe("2026-06-30T23:00:00.000Z");
  });

  it.each([
    ["2026-12-23T00:00:00Z", null], // 15 days left
    ["2026-12-24T00:00:00Z", "dont-miss"], // 14
    ["2026-12-30T23:59:59Z", "dont-miss"], // just over 7
    ["2026-12-31T00:00:00Z", "within-week"], // exactly 7
    ["2027-01-04T00:00:00Z", "hurry"], // 3
    ["2027-01-05T00:00:01Z", "hurry"], // just under 2, rounded up as deals are
    ["2027-01-06T00:00:00Z", "last-chance"], // exactly 1: the last day
    ["2027-01-06T23:59:59Z", "last-chance"],
    ["2027-01-07T00:00:00Z", null], // over
  ])("at %s is %s", (at, expected) => {
    expect(bonusUrgencyTier("2027-01-06", new Date(at))).toBe(expected);
  });

  it("follows BST on the last day", () => {
    // 30 Jun 2026 23:30 UTC is already 1 Jul in the UK: the bonus has ended.
    expect(bonusUrgencyTier("2026-06-30", new Date("2026-06-30T23:30:00Z"))).toBeNull();
    expect(bonusUrgencyTier("2026-06-30", new Date("2026-06-30T22:30:00Z"))).toBe("last-chance");
  });

  it("is never a Flash Deal", () => {
    for (let h = 0; h < 24 * 20; h += 1) {
      const at = new Date(Date.UTC(2026, 11, 18) + h * 3_600_000);
      expect(bonusUrgencyTier("2027-01-06", at)).not.toBe("flash");
    }
  });
});

describe("shared fingerprint hash (R3)", () => {
  it("is the same FNV-1a the promotion fingerprint uses", () => {
    expect(fnv1aHex("")).toBe("811c9dc5");
    const p = {
      headline: "Offer",
      subtitle: null,
      imageKey: null,
      badgeText: null,
      callToActionText: null,
      linkUrl: null,
      discountCode: null,
    };
    expect(promotionFingerprint(p)).toBe(
      fnv1aHex(JSON.stringify(["Offer", null, null, null, null, null, null, null, null, null])),
    );
  });
});

describe("the deals service (R4)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(FIXTURE_NOW);
    Object.assign(state, {
      rows: [flashRow({ id: "a" }), flashRow({ id: "b", priority: 5 })],
      loyaltyEnabled: true,
      tiers: TIERS,
      periods: [storedPeriod(CHRISTMAS)],
      throwOnPeriods: false,
    });
  });
  afterAll(() => vi.useRealTimers());

  it("adds the bonus without changing the deals or the limit", async () => {
    const withBonus = await getAllDealsForVisitor(null);
    expect(withBonus.bonus?.headline).toBe("Christmas bonus");
    state.periods = [];
    const without = await getAllDealsForVisitor(null);
    expect(without.bonus).toBeNull();
    // The limit is 1: one deal in Ending Soon either way, the other in "All deals".
    expect(withBonus.endingSoon.map((d) => d.id)).toEqual(without.endingSoon.map((d) => d.id));
    expect(withBonus.endingSoon).toHaveLength(1);
    expect(withBonus.more.map((d) => d.id)).toEqual(without.more.map((d) => d.id));
    state.periods = [storedPeriod(CHRISTMAS)];
    const panel = await getWidgetPromotionsForVisitor(null);
    expect(panel.promotions.map((d) => d.id)).toEqual(without.endingSoon.map((d) => d.id));
    expect(panel.bonus?.id).toBe("bonus-p1");
  });

  it("reads nothing more for a store with loyalty off", async () => {
    state.loyaltyEnabled = false;
    expect((await getAllDealsForVisitor(null)).bonus).toBeNull();
    expect(prisma.vendorLoyaltyTier.findMany).not.toHaveBeenCalled();
  });

  it("logs a bonus read error and keeps the deals", async () => {
    state.throwOnPeriods = true;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await getAllDealsForVisitor(null);
    expect(result.bonus).toBeNull();
    expect(result.endingSoon).toHaveLength(1);
    expect(log).toHaveBeenCalledWith("Festive bonus could not be read:", expect.any(Error));
    log.mockRestore();
  });
});

const BONUS: FestiveBonusCard = {
  id: "bonus-p1",
  headline: "Christmas bonus",
  tierLines: [
    "Silver: 1.25 points per £1 on orders of £50.00 or more.",
    "Gold: 1.5 points per £1 on orders of £100.00 or more.",
  ],
  endsLabel: "Ends Wed 6 Jan",
  urgency: "dont-miss",
  urgencyLabel: "Don't Miss Out!",
  imageUrl: null,
  fingerprint: "0badf00d",
};

function deal(id: string): WidgetPromotion {
  return {
    id,
    headline: `Deal ${id}`,
    subtitle: null,
    badgeText: null,
    ctaLabel: "Shop Deal",
    href: "/categories",
    imageUrl: null,
    altText: null,
    addMoreLabel: null,
    excludesOffers: false,
    urgency: "within-week",
    urgencyLabel: "Ends Within a Week!",
    endsLabel: "Ends Sat 26 Dec, 11:59 pm",
    fingerprint: "00000001",
  };
}

function renderPanel(body: { promotions: WidgetPromotion[]; bonus: FestiveBonusCard | null }) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => body })),
  );
  return render(
    <QuickViewProvider>
      <PromotionWidget />
    </QuickViewProvider>,
  );
}

describe("PromotionWidget with a bonus (R6-R8)", () => {
  beforeEach(() => {
    document.cookie = "store_promo_widget=; path=/; max-age=0";
  });

  it("renders for a bonus alone, as the first entry", async () => {
    renderPanel({ promotions: [], bonus: BONUS });
    const tab = await screen.findByRole("button", { name: "Ending soon deals (1)" });
    expect(tab).toBeTruthy();
    const panel = document.querySelector('[role="dialog"][aria-modal="false"]') as HTMLElement;
    expect(within(panel).getByRole("heading", { name: "Christmas bonus" })).toBeTruthy();
    expect(panel.textContent).toContain("Silver: 1.25 points per £1 on orders of £50.00 or more.");
    expect(panel.textContent).toContain("Ends Wed 6 Jan");
    expect(panel.textContent).toContain("Don't Miss Out!");
    expect(within(panel).getByRole("button", { name: /See rewards/ }).className).toBe(
      DEAL_BUTTON_CLASSES,
    );
    // The medallion stands in for a deal picture, and there is no Quick View.
    expect(panel.querySelector("img")?.getAttribute("alt")).toBe("");
    expect(within(panel).queryByRole("button", { name: /quick view/i })).toBeNull();
  });

  it("counts the bonus with the deals, and comes first", async () => {
    renderPanel({ promotions: [deal("a"), deal("b")], bonus: BONUS });
    await screen.findByRole("button", { name: "Ending soon deals (3)" });
    expect(screen.getByText("Deal 1 of 3")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Christmas bonus" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next deal" }));
    expect(screen.getByRole("button", { name: "Deal a" })).toBeTruthy();
  });

  it("hides the bonus for the session; with no deals the tab goes", async () => {
    renderPanel({ promotions: [], bonus: BONUS });
    fireEvent.click(await screen.findByRole("button", { name: /Hide this bonus/ }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /Ending soon deals/ })).toBeNull(),
    );
  });

  it("See rewards closes the panel and opens the Rewards panel", async () => {
    const opened = vi.fn();
    window.addEventListener(OPEN_REWARDS_EVENT, opened);
    renderPanel({ promotions: [], bonus: BONUS });
    const tab = await screen.findByRole("button", { name: "Ending soon deals (1)" });
    fireEvent.click(tab);
    expect(tab.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /See rewards/ }));
    expect(opened).toHaveBeenCalledTimes(1);
    expect(tab.getAttribute("aria-expanded")).toBe("false");
    window.removeEventListener(OPEN_REWARDS_EVENT, opened);
  });
});

describe("RewardsLauncher (R8)", () => {
  it("opens on the event", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => {})),
    );
    render(<RewardsLauncher initialData={null as RewardsData | null} vendorName="Example Store" />);
    const button = screen.getByRole("button", { name: "Open rewards and loyalty panel" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    act(() => openRewardsPanel());
    expect(
      screen.getByRole("button", { name: "Close rewards panel" }).getAttribute("aria-expanded"),
    ).toBe("true");
  });
});

describe("EndingSoonRow with a bonus (R9)", () => {
  it("puts the bonus card first, with See rewards and no hide or Quick View", () => {
    const opened = vi.fn();
    window.addEventListener(OPEN_REWARDS_EVENT, opened);
    const { container } = render(<EndingSoonRow deals={[]} bonus={BONUS} />);
    const items = container.querySelector("[data-ending-soon] ul")!.children;
    expect(items).toHaveLength(1);
    const card = container.querySelector("[data-festive-bonus-card]") as HTMLElement;
    expect(card.tagName).toBe("LI");
    expect(card.querySelector(".aspect-4\\/3")).not.toBeNull();
    expect(card.textContent).toContain("Christmas bonus");
    expect(card.textContent).toContain("Gold: 1.5 points per £1 on orders of £100.00 or more.");
    expect(within(card).queryByRole("button", { name: /hide|quick view/i })).toBeNull();
    fireEvent.click(within(card).getByRole("button", { name: /See rewards/ }));
    expect(opened).toHaveBeenCalledTimes(1);
    window.removeEventListener(OPEN_REWARDS_EVENT, opened);
  });

  it("lists the bonus before the deals", () => {
    const { container } = render(<EndingSoonRow deals={[deal("a")]} bonus={BONUS} />);
    const items = [...container.querySelector("[data-ending-soon] ul")!.children];
    expect(items[0].hasAttribute("data-festive-bonus-card")).toBe(true);
    expect(items[1].hasAttribute("data-deal-card")).toBe(true);
  });
});

describe("LoyaltyRatesCard off-season (R10)", () => {
  const rates = (over: Partial<LoyaltyRatesData> = {}): LoyaltyRatesData => ({
    pointsPerPoundEarned: 1,
    pencePerPointRedeemed: 1,
    tiers: TIERS,
    periods: [CHRISTMAS],
    today: "2026-12-22",
    exampleAmountsPence: [],
    ...over,
  });

  it("shows Standard only outside a bonus period", () => {
    const { container } = render(
      <LoyaltyRatesCard rates={rates({ periods: [] })} storeName="Example Store" authenticated />,
    );
    const text = container.textContent ?? "";
    expect(text).toContain("Earn 1 point per £1 spent.");
    expect(text).toContain("100 points = £1.00 off your next shop!");
    expect(container.querySelector("[data-bonus-status]")?.textContent).toBe(
      "Silver and Gold bonus rates return during special occasions.",
    );
    expect(text).not.toContain("Spend £50.00");
    expect(container.querySelector("table")).toBeNull();
  });

  it("shows the tiers and the examples during a bonus period", () => {
    const { container } = render(
      <LoyaltyRatesCard rates={rates()} storeName="Example Store" authenticated />,
    );
    expect(container.textContent).toContain(
      "Spend £50.00 or more in a single order and earn 1.25 points per £1.",
    );
    expect(container.querySelectorAll("tbody tr")).toHaveLength(7);
  });

  it("keeps the Standard examples for a store with no tiers", () => {
    const { container } = render(
      <LoyaltyRatesCard
        rates={rates({ tiers: [], periods: [] })}
        storeName="Example Store"
        authenticated
      />,
    );
    expect(container.querySelector("[data-bonus-status]")).toBeNull();
    expect(container.querySelectorAll("tbody tr")).toHaveLength(7);
  });
});
