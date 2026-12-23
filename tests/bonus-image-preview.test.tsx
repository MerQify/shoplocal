// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { LoyaltyRatesData, LoyaltyTier } from "@/lib/loyalty";
import type { StoredBonusPeriod } from "@/lib/repositories/loyalty-bonus";

/**
 * #1913 — bonus period pictures (R1-R7), "special occasions" wording (R8) and `/staff/loyalty`'s
 * "What shoppers see" preview (R9).
 */
const h = vi.hoisted(() => ({
  requireVendorRole: vi.fn(),
  setBonusPeriodImage: vi.fn(async () => 1),
  listBonusPeriods: vi.fn(async () => [] as unknown[]),
  presignPut: vi.fn(async (key: string) => `https://upload.example/${key}`),
  generateAndStoreImage: vi.fn(),
  revalidatePath: vi.fn(),
  config: { loyaltyEnabled: true, pointsPerPoundEarned: 1, pencePerPointRedeemed: 1 },
  tiers: [] as unknown[],
  exampleAmounts: [] as number[],
}));

vi.mock("@/lib/auth-rbac", () => ({ requireVendorRole: () => h.requireVendorRole() }));
vi.mock("next/cache", () => ({ revalidatePath: h.revalidatePath }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/staff/loyalty",
  redirect: vi.fn(),
}));
vi.mock("@/lib/loyalty-bonus-service", () => ({
  setBonusPeriodImage: (...a: unknown[]) =>
    (h.setBonusPeriodImage as (...x: unknown[]) => unknown)(...a),
  listBonusPeriods: (...a: unknown[]) => (h.listBonusPeriods as (...x: unknown[]) => unknown)(...a),
  listExampleAmounts: async () => h.exampleAmounts,
  addBonusPeriod: vi.fn(),
  removeBonusPeriod: vi.fn(),
  replaceExampleAmounts: vi.fn(),
}));
vi.mock("@/lib/storage", async (orig) => ({
  ...(await orig<typeof import("@/lib/storage")>()),
  getStorage: () => ({ presignPut: h.presignPut }),
}));
vi.mock("@/lib/ai-image-store", () => ({
  AI_UNAVAILABLE_MESSAGE: "AI pictures are unavailable right now.",
  generateAndStoreImage: (...a: unknown[]) => h.generateAndStoreImage(...a),
}));
vi.mock("@/lib/ai-meter-service", () => ({ getVendorAiMeter: () => ({}) }));
vi.mock("@/lib/config", () => ({ getEnv: () => ({ CDN_BASE_URL: "https://cdn.example" }) }));
vi.mock("@/lib/loyalty-service", () => ({
  getLoyaltyRepository: () => ({
    config: async () => ({ ...h.config, minRedeemPoints: 100, tierWindowDays: 30 }),
    tiers: async () => h.tiers,
  }),
}));
vi.mock("@/lib/referral-offer-service", () => ({
  getReferralOffer: async () => ({
    friendDiscountPence: 500,
    friendMinOrderPence: 2000,
    referrerBonusPoints: 100,
  }),
}));
vi.mock("@/lib/vendor-service", () => ({
  getCurrentVendorProfile: async () => ({ name: "Example Store" }),
}));

const { setBonusPeriodImage, listBonusPeriods } = await import("@/lib/repositories/loyalty-bonus");
const actions = await import("@/features/admin/loyalty-bonus");
const { POST: generate } = await import("@/app/api/admin/loyalty/bonus-image-generate/route");
const { buildBonusPeriodImagePrompt } = await import("@/lib/ai-image-prompts");
const { festiveBonusCard } = await import("@/lib/festive-bonus");
const { bonusDayRates, previewBonusCard, PREVIEW_PERIOD_NAME } =
  await import("@/lib/loyalty-preview");
const { FestiveBonusDealCard } = await import("@/components/promotions/FestiveBonusDealCard");
const { LoyaltyRatesCard } = await import("@/components/rewards/LoyaltyRatesCard");
const { LoyaltyShopperPreview } = await import("@/components/staff/LoyaltyShopperPreview");
const { WaysToEarnAccordion } = await import("@/components/rewards/WaysToEarnAccordion");
const StaffLoyaltyPage = (await import("@/app/(admin)/staff/loyalty/page")).default;

const TIERS: LoyaltyTier[] = [
  { key: "SILVER", name: "Silver", thresholdPence: 5000, multiplierBps: 12500 },
  { key: "GOLD", name: "Gold", thresholdPence: 10000, multiplierBps: 15000 },
];
const XMAS: StoredBonusPeriod = {
  id: "p1",
  name: "X'Mas",
  startDay: "2026-12-20",
  endDay: "2026-12-26",
  imageKey: null,
  imageNeedsReview: false,
};
const NOW = new Date("2026-12-23T12:00:00Z");
const ADMIN = { ok: true, vendorId: "vendor-a" };
const PREFIX = "loyalty-bonus/vendor-a/";

beforeEach(() => {
  vi.clearAllMocks();
  h.requireVendorRole.mockResolvedValue(ADMIN);
  h.setBonusPeriodImage.mockResolvedValue(1);
  h.listBonusPeriods.mockResolvedValue([XMAS]);
  Object.assign(h, {
    config: { loyaltyEnabled: true, pointsPerPoundEarned: 1, pencePerPointRedeemed: 1 },
    tiers: TIERS,
    exampleAmounts: [],
  });
});
afterEach(() => cleanup());

describe("repository (R2)", () => {
  it("writes only this store's period, and never flags an empty picture", async () => {
    const updateMany = vi.fn(async () => ({ count: 0 }));
    const db = { loyaltyBonusPeriod: { updateMany } } as never;
    expect(
      await setBonusPeriodImage(db, "vendor-a", "other-store-id", {
        imageKey: null,
        imageNeedsReview: true,
      }),
    ).toBe(0);
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: "other-store-id", vendorId: "vendor-a" },
      data: { imageKey: null, imageNeedsReview: false },
    });
  });

  it("lists the picture fields", async () => {
    const findMany = vi.fn(async () => [
      {
        id: "p1",
        name: "Eid",
        startDate: new Date("2027-03-20T00:00:00Z"),
        endDate: new Date("2027-03-22T00:00:00Z"),
        imageKey: "loyalty-bonus/vendor-a/x.webp",
        imageNeedsReview: true,
      },
    ]);
    const [p] = await listBonusPeriods({ loyaltyBonusPeriod: { findMany } } as never, "vendor-a");
    expect(p).toEqual({
      id: "p1",
      name: "Eid",
      startDay: "2027-03-20",
      endDay: "2027-03-22",
      imageKey: "loyalty-bonus/vendor-a/x.webp",
      imageNeedsReview: true,
    });
  });
});

describe("picture actions (R3)", () => {
  it("refuses a non-admin and writes nothing", async () => {
    h.requireVendorRole.mockResolvedValue({ ok: false, status: 403 });
    for (const result of [
      await actions.requestBonusImageUpload(1000),
      await actions.setLoyaltyBonusImage("p1", `${PREFIX}a.webp`, "upload"),
      await actions.approveLoyaltyBonusImage("p1"),
      await actions.removeLoyaltyBonusImage("p1"),
    ]) {
      expect(result).toEqual({
        ok: false,
        error: "You don't have permission to change this store's loyalty settings.",
      });
    }
    expect(h.setBonusPeriodImage).not.toHaveBeenCalled();
    expect(h.presignPut).not.toHaveBeenCalled();
  });

  it("presigns a key under the store's own prefix, within the size limit", async () => {
    const res = await actions.requestBonusImageUpload(1000);
    expect(res.ok && res.value.key).toMatch(/^loyalty-bonus\/vendor-a\/[0-9a-f-]{36}\.webp$/);
    expect((await actions.requestBonusImageUpload(0)).ok).toBe(false);
    expect((await actions.requestBonusImageUpload(3 * 1024 * 1024)).ok).toBe(false);
  });

  it.each([
    ["another store's key", "loyalty-bonus/vendor-b/a.webp"],
    ["another kind of key", "promotions/vendor-a/a.webp"],
    ["a path escape", `${PREFIX}../vendor-b/a.webp`],
  ])("refuses %s", async (_label, key) => {
    expect(await actions.setLoyaltyBonusImage("p1", key, "upload")).toEqual({
      ok: false,
      error: "That picture can't be used.",
    });
    expect(h.setBonusPeriodImage).not.toHaveBeenCalled();
  });

  it("flags an AI picture and not an upload", async () => {
    await actions.setLoyaltyBonusImage("p1", `${PREFIX}a.webp`, "upload");
    await actions.setLoyaltyBonusImage("p1", `${PREFIX}b.webp`, "ai");
    expect(h.setBonusPeriodImage.mock.calls).toEqual([
      ["vendor-a", "p1", { imageKey: `${PREFIX}a.webp`, imageNeedsReview: false }],
      ["vendor-a", "p1", { imageKey: `${PREFIX}b.webp`, imageNeedsReview: true }],
    ]);
    expect(h.revalidatePath).toHaveBeenCalledWith("/staff/loyalty");
  });

  it("reports a period that is gone", async () => {
    h.setBonusPeriodImage.mockResolvedValue(0);
    expect(await actions.setLoyaltyBonusImage("gone", `${PREFIX}a.webp`, "upload")).toEqual({
      ok: false,
      error: "That bonus period no longer exists.",
    });
    expect(await actions.removeLoyaltyBonusImage("gone")).toEqual({
      ok: false,
      error: "That bonus period no longer exists.",
    });
    h.listBonusPeriods.mockResolvedValue([]);
    expect((await actions.approveLoyaltyBonusImage("gone")).ok).toBe(false);
  });

  it("approves by clearing the flag and removes both fields", async () => {
    h.listBonusPeriods.mockResolvedValue([
      { ...XMAS, imageKey: `${PREFIX}b.webp`, imageNeedsReview: true },
    ]);
    await actions.approveLoyaltyBonusImage("p1");
    await actions.removeLoyaltyBonusImage("p1");
    expect(h.setBonusPeriodImage.mock.calls).toEqual([
      ["vendor-a", "p1", { imageKey: `${PREFIX}b.webp`, imageNeedsReview: false }],
      ["vendor-a", "p1", { imageKey: null, imageNeedsReview: false }],
    ]);
  });
});

describe("Generate with AI (R4)", () => {
  const call = (periodId: unknown) =>
    generate(new Request("http://x/api", { method: "POST", body: JSON.stringify({ periodId }) }));

  it("refuses a non-admin", async () => {
    h.requireVendorRole.mockResolvedValue({ ok: false, status: 403, reason: "Forbidden" });
    expect((await call("p1")).status).toBe(403);
    expect(h.generateAndStoreImage).not.toHaveBeenCalled();
  });

  it("refuses another store's or an unknown period", async () => {
    const res = await call("not-mine");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "That bonus period no longer exists." });
  });

  it("generates under the store's prefix from the period's name, without saving", async () => {
    h.generateAndStoreImage.mockResolvedValue({ ok: true, imageKey: `${PREFIX}g.png` });
    const res = await call("p1");
    expect(await res.json()).toEqual({
      imageKey: `${PREFIX}g.png`,
      imageUrl: `https://cdn.example/${PREFIX}g.png`,
    });
    const [prompt, key] = h.generateAndStoreImage.mock.calls[0] as [string, string];
    expect(prompt).toContain("X'Mas");
    expect(key).toMatch(/^loyalty-bonus\/vendor-a\/.+\.png$/);
    expect(h.setBonusPeriodImage).not.toHaveBeenCalled();
  });

  it("answers the budget and unavailable refusals as banners do", async () => {
    h.generateAndStoreImage.mockResolvedValue({
      ok: false,
      budgetRefused: { allowed: false, scope: "vendor", usedNeurons: 3012.4, budgetNeurons: 3000 },
    });
    const refused = await call("p1");
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({
      error:
        "This store has used its AI allowance for today (3,013 of 3,000 neurons). It resets at 00:00 UTC.",
    });
    h.generateAndStoreImage.mockResolvedValue({ ok: false });
    const res = await call("p1");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "AI pictures are unavailable right now." });
  });

  it("builds a sanitised prompt with no text in the picture", () => {
    const prompt = buildBonusPeriodImagePrompt("Christmas chicken wings feast");
    expect(prompt).not.toMatch(/chicken wings/i);
    expect(prompt).toContain("No text");
    expect(prompt).toContain("No people");
    // Validation run 1: a "gold coin motif" came back as crypto coins with lettering.
    expect(prompt).not.toMatch(/coin motif/i);
    // Validation run 2: the model painted the occasion's name; the scene is described as unprinted.
    expect(prompt).toContain("Every surface is plain and unprinted");
    expect(prompt).not.toMatch(/rewards bonus|local shop/i);
    expect(prompt).toContain(
      "No coins, no money, no banknotes, no currency or cryptocurrency symbols.",
    );
    expect(buildBonusPeriodImagePrompt("  ")).toContain("a special occasion");
  });
});

describe("the bonus card's picture (R6, R7)", () => {
  const card = (imageKey: string | null, cdnBaseUrl: string | null = "https://cdn.example") =>
    festiveBonusCard({
      loyaltyEnabled: true,
      pointsPerPoundEarned: 1,
      tiers: TIERS,
      periods: [{ ...XMAS, imageKey }],
      now: NOW,
      cdnBaseUrl,
    })!;

  it("composes the picture's URL at read time, and changes the fingerprint", () => {
    expect(card(`${PREFIX}a.webp`).imageUrl).toBe(`https://cdn.example/${PREFIX}a.webp`);
    expect(card(null).imageUrl).toBeNull();
    expect(card(`${PREFIX}a.webp`, null).imageUrl).toBeNull();
    expect(card(`${PREFIX}a.webp`).fingerprint).not.toBe(card(null).fingerprint);
    expect(card(`${PREFIX}a.webp`).fingerprint).not.toBe(card(`${PREFIX}b.webp`).fingerprint);
  });

  it("shows the picture fitted in the Shop card, else the medallion", () => {
    const { container, rerender } = render(
      <FestiveBonusDealCard bonus={card(`${PREFIX}a.webp`)} />,
    );
    const img = container.querySelector(`img[src="https://cdn.example/${PREFIX}a.webp"]`);
    expect(img?.getAttribute("alt")).toBe("");
    expect(img?.className).toContain("object-cover"); // #1917 — fills the box
    rerender(<FestiveBonusDealCard bonus={card(null)} />);
    expect(container.querySelector(`img[src^="https://cdn.example/${PREFIX}"]`)).toBeNull();
    expect(container.querySelector("img")).not.toBeNull(); // the medallion
  });

  it("renders See rewards as a non-button in the staff preview", () => {
    render(<FestiveBonusDealCard bonus={card(null)} interactive={false} />);
    expect(screen.queryByRole("button", { name: /See rewards/ })).toBeNull();
    expect(screen.getByText("See rewards")).toBeTruthy();
  });
});

describe("special occasions wording (R8)", () => {
  const rates = (over: Partial<LoyaltyRatesData> = {}): LoyaltyRatesData => ({
    pointsPerPoundEarned: 1,
    pencePerPointRedeemed: 1,
    tiers: TIERS,
    periods: [],
    today: "2026-12-23",
    exampleAmountsPence: [],
    ...over,
  });

  it("says special occasions off-season and in Ways to earn", () => {
    const { container } = render(
      <LoyaltyRatesCard rates={rates()} storeName="Example Store" authenticated />,
    );
    expect(container.querySelector("[data-bonus-status]")?.textContent).toBe(
      "Silver and Gold bonus rates return during special occasions.",
    );
    cleanup();
    render(
      <WaysToEarnAccordion
        pointsPerPoundEarned={1}
        rewardPoints={100}
        discountOffPence={500}
        minOrderPence={2000}
        maxMultiplier={1.5}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /ways to earn/i }));
    expect(screen.getByText("Special occasions: up to 1.5× points on bigger orders.")).toBeTruthy();
  });

  it("has no shopper-visible 'festive' in rewards or promotions components", () => {
    const offenders: string[] = [];
    for (const dir of ["components/rewards", "components/promotions"]) {
      for (const file of readdirSync(dir).filter((f) => f.endsWith(".tsx") || f.endsWith(".ts"))) {
        const code = readFileSync(join(dir, file), "utf8")
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .replace(/(^|[^:])\/\/.*$/gm, "$1");
        const strings = code.match(/(["'`])(?:(?!\1)[^\\]|\\.)*\1/g) ?? [];
        const jsxText = code.match(/>[^<>{}]*</g) ?? [];
        for (const s of [...strings, ...jsxText]) {
          if (/festive/i.test(s) && !/^["'`]@\//.test(s) && !/^["'`]\.\.?\//.test(s)) {
            offenders.push(`${file}: ${s}`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("What shoppers see (R9)", () => {
  const rates = (over: Partial<LoyaltyRatesData> = {}): LoyaltyRatesData => ({
    pointsPerPoundEarned: 1,
    pencePerPointRedeemed: 1,
    tiers: TIERS,
    periods: [],
    today: "2026-12-23",
    exampleAmountsPence: [],
    ...over,
  });

  it("picks the bonus-day state: active, else next, else a synthetic period", () => {
    const active = rates({ periods: [XMAS] });
    expect(bonusDayRates(active)).toBe(active);
    const next = bonusDayRates(
      rates({ periods: [{ ...XMAS, startDay: "2027-01-05", endDay: "2027-01-06" }] }),
    );
    expect(next?.today).toBe("2027-01-05");
    const none = bonusDayRates(rates());
    expect(none?.periods).toEqual([
      { name: PREVIEW_PERIOD_NAME, startDay: "2026-12-23", endDay: "2026-12-23" },
    ]);
    expect(bonusDayRates(rates({ tiers: [] }))).toBeNull();
  });

  it("builds the Ending Soon card for the active or next period only", () => {
    const base = {
      loyaltyEnabled: true,
      pointsPerPoundEarned: 1,
      tiers: TIERS,
      today: "2026-12-23",
      now: NOW,
      cdnBaseUrl: null,
    };
    expect(previewBonusCard({ ...base, periods: [XMAS] })?.headline).toBe("X'Mas bonus");
    const eid = { ...XMAS, id: "p2", name: "Eid", startDay: "2027-03-20", endDay: "2027-03-22" };
    expect(previewBonusCard({ ...base, periods: [eid] })?.headline).toBe("Eid bonus");
    expect(previewBonusCard({ ...base, periods: [] })).toBeNull();
    expect(previewBonusCard({ ...base, periods: [XMAS], loyaltyEnabled: false })).toBeNull();
  });

  it("renders right now, on a bonus day and the Ending Soon card", () => {
    const bonusCard = previewBonusCard({
      loyaltyEnabled: true,
      pointsPerPoundEarned: 1,
      tiers: TIERS,
      periods: [XMAS],
      today: "2026-12-23",
      now: NOW,
      cdnBaseUrl: null,
    });
    const { container } = render(
      <LoyaltyShopperPreview
        rates={rates({ periods: [XMAS] })}
        storeName="Example Store"
        bonusCard={bonusCard}
      />,
    );
    const now = container.querySelector<HTMLElement>('[data-preview="now"]')!;
    expect(now.textContent).toContain("Earn reward points every time you shop at Example Store.");
    expect(now.textContent).toContain("X'Mas bonus on until Sat 26 Dec.");
    expect(container.querySelector('[data-preview="bonus-day"]')).not.toBeNull();
    const ending = container.querySelector<HTMLElement>('[data-preview="ending-soon"]')!;
    expect(within(ending).getByText("X'Mas bonus")).toBeTruthy();
  });

  it("the page shows it first while loyalty is on, and not with loyalty off", async () => {
    render(await StaffLoyaltyPage());
    const preview = document.querySelector("[data-shopper-preview]");
    expect(preview).not.toBeNull();
    const headings = [...document.querySelectorAll("h2")].map((e) => e.textContent);
    expect(headings[0]).toBe("What shoppers see");
    expect(headings).toContain("Bonus periods (special occasions)");
    cleanup();
    h.config = { ...h.config, loyaltyEnabled: false };
    render(await StaffLoyaltyPage());
    expect(document.querySelector("[data-shopper-preview]")).toBeNull();
  });
});
