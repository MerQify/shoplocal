// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import {
  DEFAULT_EXAMPLE_AMOUNTS_PENCE,
  DEFAULT_MULTIPLIER_BPS,
  isBonusDay,
  loyaltyExamples,
  orderMultiplierBps,
  type BonusPeriod,
  type LoyaltyRatesData,
  type LoyaltyTier,
} from "@/lib/loyalty";
import { earnPoints } from "@/lib/repositories/loyalty";
import {
  BONUS_END_FIELD,
  BONUS_ID_FIELD,
  BONUS_NAME_FIELD,
  BONUS_START_FIELD,
  EXAMPLE_AMOUNTS_FIELD,
  LOYALTY_BONUS_ERRORS,
  initialLoyaltySettingFormState,
  parseBonusPeriod,
  parseExampleAmounts,
} from "@/lib/loyalty-bonus-settings";
import { LoyaltyRatesCard } from "@/components/rewards/LoyaltyRatesCard";

/**
 * #1908 — per-order Silver/Gold rates during admin-set festive bonus periods (R2-R9).
 */

const requireVendorRole = vi.fn();
const service = {
  addBonusPeriod: vi.fn(async () => {}),
  removeBonusPeriod: vi.fn(async () => 1),
  replaceExampleAmounts: vi.fn(async () => {}),
};
vi.mock("@/lib/auth-rbac", () => ({ requireVendorRole: () => requireVendorRole() }));
vi.mock("@/lib/loyalty-bonus-service", () => ({
  addBonusPeriod: (...a: unknown[]) => service.addBonusPeriod(...(a as [])),
  removeBonusPeriod: (...a: unknown[]) => service.removeBonusPeriod(...(a as [])),
  replaceExampleAmounts: (...a: unknown[]) => service.replaceExampleAmounts(...(a as [])),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { addLoyaltyBonusPeriod, removeLoyaltyBonusPeriod, saveLoyaltyExampleAmounts } =
  await import("@/features/admin/loyalty-bonus");

const TIERS: LoyaltyTier[] = [
  { key: "GOLD", name: "Gold", thresholdPence: 10000, multiplierBps: 15000 },
  { key: "SILVER", name: "Silver", thresholdPence: 5000, multiplierBps: 12500 },
];
const CHRISTMAS: BonusPeriod = { name: "Christmas", startDay: "2026-12-01", endDay: "2027-01-06" };

describe("isBonusDay (R2)", () => {
  it.each([
    ["2026-12-01", true],
    ["2027-01-06", true],
    ["2026-12-25", true],
    ["2026-11-30", false],
    ["2027-01-07", false],
  ])("%s is a bonus day: %s", (day, expected) => {
    expect(isBonusDay([CHRISTMAS], day)).toBe(expected);
  });
  it("is never a bonus day with no periods", () => {
    expect(isBonusDay([], "2026-12-25")).toBe(false);
  });
});

describe("orderMultiplierBps (R3)", () => {
  it("uses the order's own tier on a bonus day", () => {
    expect(orderMultiplierBps(TIERS, 4999, true)).toBe(DEFAULT_MULTIPLIER_BPS);
    expect(orderMultiplierBps(TIERS, 5000, true)).toBe(12500);
    expect(orderMultiplierBps(TIERS, 9999, true)).toBe(12500);
    expect(orderMultiplierBps(TIERS, 10000, true)).toBe(15000);
  });
  it("is the standard rate on any other day", () => {
    expect(orderMultiplierBps(TIERS, 20000, false)).toBe(DEFAULT_MULTIPLIER_BPS);
  });
});

describe("loyaltyExamples (R4)", () => {
  const config = { pointsPerPoundEarned: 1, pencePerPointRedeemed: 1 };
  it("is the owner's table, rounded down to whole points", () => {
    const rows = loyaltyExamples(DEFAULT_EXAMPLE_AMOUNTS_PENCE, config, TIERS);
    expect(rows.map((r) => [r.amountPence, r.rateName, r.points, r.valuePence])).toEqual([
      [2500, "Standard", 25, 25],
      [4900, "Standard", 49, 49],
      [5000, "Silver", 62, 62],
      [7500, "Silver", 93, 93],
      [10000, "Gold", 150, 150],
      [15000, "Gold", 225, 225],
      [20000, "Gold", 300, 300],
    ]);
  });
  it("uses the defaults when the store has none, and sorts and de-duplicates its own", () => {
    expect(loyaltyExamples([], config, TIERS)).toHaveLength(DEFAULT_EXAMPLE_AMOUNTS_PENCE.length);
    expect(loyaltyExamples([10000, 2500, 2500], config, TIERS).map((r) => r.amountPence)).toEqual([
      2500, 10000,
    ]);
  });
  it("follows the store's own rate and point value", () => {
    const [row] = loyaltyExamples(
      [5000],
      { pointsPerPoundEarned: 2, pencePerPointRedeemed: 2 },
      TIERS,
    );
    expect(row).toMatchObject({ rateName: "Silver", points: 125, valuePence: 250 });
  });
});

describe("earnPoints on a bonus day or not (R5)", () => {
  function tx() {
    const ledger = vi.fn(async () => ({}));
    return {
      db: {
        loyaltyAccount: { findUnique: vi.fn(async () => null), create: vi.fn(async () => ({})) },
        loyaltyLedgerEntry: { create: ledger },
      } as never,
      ledger,
    };
  }
  const config = {
    loyaltyEnabled: true,
    pointsPerPoundEarned: 1,
    pencePerPointRedeemed: 1,
    minRedeemPoints: 100,
    tierWindowDays: 30,
    pointsExpiryMonths: null,
  };
  const earn = (subtotalPence: number, bonusDay: boolean) => {
    const t = tx();
    return earnPoints(t.db, "v-1", {
      userId: "u-1",
      orderId: "o-1",
      subtotalPence,
      discountPence: 0,
      config,
      tiers: TIERS,
      bonusDay,
    }).then((points) => ({ points, ledger: t.ledger }));
  };

  it("£50 earns 62 on a bonus day and records Silver", async () => {
    const { points, ledger } = await earn(5000, true);
    expect(points).toBe(62);
    expect(ledger).toHaveBeenCalledWith({
      data: expect.objectContaining({ points: 62, tierKey: "SILVER", multiplierBps: 12500 }),
    });
  });
  it("£50 earns 50 on any other day and records no tier", async () => {
    const { points, ledger } = await earn(5000, false);
    expect(points).toBe(50);
    expect(ledger).toHaveBeenCalledWith({
      data: expect.objectContaining({ points: 50, tierKey: null, multiplierBps: 10000 }),
    });
  });
  it("£100 earns 150 on a bonus day", async () => {
    expect((await earn(10000, true)).points).toBe(150);
  });
});

describe("staff validation (R6)", () => {
  const form = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [k, v] of Object.entries(fields)) data.set(k, v);
    return data;
  };

  it("accepts a period with the first day on or before the last", () => {
    expect(
      parseBonusPeriod(
        form({
          [BONUS_NAME_FIELD]: " Christmas ",
          [BONUS_START_FIELD]: "2026-12-01",
          [BONUS_END_FIELD]: "2026-12-01",
        }),
      ),
    ).toEqual({
      ok: true,
      period: { name: "Christmas", startDay: "2026-12-01", endDay: "2026-12-01" },
    });
  });
  it.each([
    [
      {
        [BONUS_NAME_FIELD]: "",
        [BONUS_START_FIELD]: "2026-12-01",
        [BONUS_END_FIELD]: "2026-12-02",
      },
      LOYALTY_BONUS_ERRORS.name,
    ],
    [
      {
        [BONUS_NAME_FIELD]: "x".repeat(61),
        [BONUS_START_FIELD]: "2026-12-01",
        [BONUS_END_FIELD]: "2026-12-02",
      },
      LOYALTY_BONUS_ERRORS.name,
    ],
    [
      {
        [BONUS_NAME_FIELD]: "Eid",
        [BONUS_START_FIELD]: "2026-12-05",
        [BONUS_END_FIELD]: "2026-12-01",
      },
      LOYALTY_BONUS_ERRORS.dates,
    ],
    [
      {
        [BONUS_NAME_FIELD]: "Eid",
        [BONUS_START_FIELD]: "2026-02-31",
        [BONUS_END_FIELD]: "2026-03-01",
      },
      LOYALTY_BONUS_ERRORS.dates,
    ],
  ])("refuses %j", (fields, error) => {
    expect(parseBonusPeriod(form(fields))).toEqual({ ok: false, error });
  });

  it("parses example amounts: sorted, de-duplicated, in pence", () => {
    expect(parseExampleAmounts(form({ [EXAMPLE_AMOUNTS_FIELD]: "100, 25, 49.50, 25" }))).toEqual({
      ok: true,
      amountsPence: [2500, 4950, 10000],
    });
  });
  it.each(["", "0.99", "1000.01", "abc", "1,2,3,4,5,6,7,8,9,10,11"])(
    "refuses amounts %j",
    (value) => {
      expect(parseExampleAmounts(form({ [EXAMPLE_AMOUNTS_FIELD]: value }))).toEqual({
        ok: false,
        error: LOYALTY_BONUS_ERRORS.amounts,
      });
    },
  );
  it("states the messages exactly", () => {
    expect(LOYALTY_BONUS_ERRORS).toEqual({
      name: "Enter a name of up to 60 characters.",
      dates: "The first day must be on or before the last day.",
      amounts: "Enter 1 to 10 amounts from £1 to £1,000, separated by commas.",
    });
  });
});

describe("staff actions are store-admin only (R6)", () => {
  beforeEach(() => {
    requireVendorRole.mockReset();
    Object.values(service).forEach((fn) => fn.mockClear());
  });
  const refused = {
    error: "You don't have permission to change this store's loyalty settings.",
    saved: false,
  };

  it("refuses a non-admin on all three and writes nothing", async () => {
    requireVendorRole.mockResolvedValue({ ok: false, status: 403 });
    const data = new FormData();
    expect(await addLoyaltyBonusPeriod(initialLoyaltySettingFormState, data)).toEqual(refused);
    expect(await removeLoyaltyBonusPeriod(initialLoyaltySettingFormState, data)).toEqual(refused);
    expect(await saveLoyaltyExampleAmounts(initialLoyaltySettingFormState, data)).toEqual(refused);
    Object.values(service).forEach((fn) => expect(fn).not.toHaveBeenCalled());
  });

  it("writes for the admin's own vendor", async () => {
    requireVendorRole.mockResolvedValue({ ok: true, vendorId: "vendor-a" });
    const add = new FormData();
    add.set(BONUS_NAME_FIELD, "Christmas");
    add.set(BONUS_START_FIELD, "2026-12-01");
    add.set(BONUS_END_FIELD, "2027-01-06");
    expect(await addLoyaltyBonusPeriod(initialLoyaltySettingFormState, add)).toEqual({
      error: null,
      saved: true,
    });
    expect(service.addBonusPeriod).toHaveBeenCalledWith("vendor-a", {
      name: "Christmas",
      startDay: "2026-12-01",
      endDay: "2027-01-06",
    });
    const remove = new FormData();
    remove.set(BONUS_ID_FIELD, "p-1");
    await removeLoyaltyBonusPeriod(initialLoyaltySettingFormState, remove);
    expect(service.removeBonusPeriod).toHaveBeenCalledWith("vendor-a", "p-1");
    const amounts = new FormData();
    amounts.set(EXAMPLE_AMOUNTS_FIELD, "25, 50, 100");
    await saveLoyaltyExampleAmounts(initialLoyaltySettingFormState, amounts);
    expect(service.replaceExampleAmounts).toHaveBeenCalledWith("vendor-a", [2500, 5000, 10000]);
  });
});

describe("LoyaltyRatesCard (R7)", () => {
  const rates = (over: Partial<LoyaltyRatesData> = {}): LoyaltyRatesData => ({
    pointsPerPoundEarned: 1,
    pencePerPointRedeemed: 1,
    tiers: TIERS,
    periods: [CHRISTMAS],
    today: "2026-12-22",
    exampleAmountsPence: [],
    ...over,
  });

  it("states the store's rates, the point value, an active bonus and the examples", () => {
    const { container } = render(
      <LoyaltyRatesCard rates={rates()} storeName="Example Store" authenticated={false} />,
    );
    const text = container.textContent ?? "";
    expect(text).toContain("Sign in and earn reward points every time you shop at Example Store.");
    expect(text).toContain("Earn 1 point per £1 spent.");
    expect(text).toContain("Spend £50.00 or more in a single order and earn 1.25 points per £1.");
    expect(text).toContain("Spend £100.00 or more in a single order and earn 1.5 points per £1.");
    expect(text).toContain("100 points = £1.00 off your next shop!");
    expect(container.querySelector("[data-bonus-status]")?.textContent).toBe(
      "Christmas bonus on until Wed 6 Jan.",
    );
    const rows = [...container.querySelectorAll("tbody tr")].map((tr) =>
      [...tr.querySelectorAll("td")].map((td) => td.textContent),
    );
    expect(rows[2]).toEqual(["£50.00", "Silver", "62", "£0.62"]);
    expect(rows[6]).toEqual(["£200.00", "Gold", "300", "£3.00"]);
    expect(text).not.toMatch(/[\u{1F300}-\u{1FAFF}☀-➿]/u);
    cleanup();
  });

  it("says when the bonus rates return, and the next period, outside a bonus period (#1910 R10)", () => {
    const { container } = render(
      <LoyaltyRatesCard
        rates={rates({ today: "2026-11-01" })}
        storeName="Example Store"
        authenticated
      />,
    );
    expect(container.textContent).toContain(
      "Earn reward points every time you shop at Example Store.",
    );
    expect(container.querySelector("[data-bonus-status]")?.textContent).toBe(
      "Silver and Gold bonus rates return during special occasions. Next: Christmas, Tue 1 Dec – Wed 6 Jan.",
    );
    cleanup();
  });
});
