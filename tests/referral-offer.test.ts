import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  parseReferralOffer,
  poundsToPence,
  REFERRAL_BONUS_POINTS_FIELD,
  REFERRAL_DISCOUNT_FIELD,
  REFERRAL_MIN_ORDER_FIELD,
  REFERRAL_OFFER_ERRORS,
  initialReferralOfferFormState,
} from "@/lib/referral-offer-settings";
import {
  awardStoreReferralBonus,
  getReferralOffer,
  setReferralOffer,
} from "@/lib/repositories/referral-offer";
import { DEFAULT_REFERRAL_OFFER } from "@/lib/referrals";

/**
 * #1902 — the store's referral offer: the form's limits (R3), the admin-only save (R4), the write's
 * scope (R2) and the referrer's bonus (R7). The real-database proof of R2 on the WebSocket client is
 * `tests/referral-offer.integration.test.ts`.
 */

const requireVendorRole = vi.fn();
const setReferralOfferService = vi.fn();
vi.mock("@/lib/auth-rbac", () => ({ requireVendorRole: () => requireVendorRole() }));
vi.mock("@/lib/referral-offer-service", () => ({
  setReferralOffer: (vendorId: string, offer: unknown) => setReferralOfferService(vendorId, offer),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { saveReferralOffer } = await import("@/features/admin/referral-offer");

function form(discount: string, minOrder: string, points: string) {
  const data = new FormData();
  data.set(REFERRAL_DISCOUNT_FIELD, discount);
  data.set(REFERRAL_MIN_ORDER_FIELD, minOrder);
  data.set(REFERRAL_BONUS_POINTS_FIELD, points);
  return data;
}

describe("poundsToPence", () => {
  it.each([
    ["5", 500],
    ["5.5", 550],
    ["19.99", 1999],
    ["£3.00", 300],
    [" 20 ", 2000],
  ] as const)("%j is %i pence", (raw, pence) => {
    expect(poundsToPence(raw)).toBe(pence);
  });
  it.each(["", "abc", "5.123", "-1", "1e3", "5,00"])("%j is not an amount", (raw) => {
    expect(poundsToPence(raw)).toBeNull();
  });
});

describe("parseReferralOffer (R3)", () => {
  it("accepts the limits' edges and returns pence and points", () => {
    expect(parseReferralOffer(form("1.00", "100.00", "0"))).toEqual({
      ok: true,
      offer: { discountPence: 100, minOrderPence: 10000, rewardPoints: 0 },
    });
    expect(parseReferralOffer(form("20.00", "20.00", "1000"))).toEqual({
      ok: true,
      offer: { discountPence: 2000, minOrderPence: 2000, rewardPoints: 1000 },
    });
  });

  it("accepts a discount equal to the minimum", () => {
    expect(parseReferralOffer(form("5", "5", "100")).ok).toBe(true);
  });

  it.each([
    ["0.99", "20", "100", REFERRAL_OFFER_ERRORS.discount],
    ["20.01", "30", "100", REFERRAL_OFFER_ERRORS.discount],
    ["abc", "20", "100", REFERRAL_OFFER_ERRORS.discount],
    ["5", "100.01", "100", REFERRAL_OFFER_ERRORS.minOrder],
    ["5", "", "100", REFERRAL_OFFER_ERRORS.minOrder],
    ["5", "20", "1001", REFERRAL_OFFER_ERRORS.points],
    ["5", "20", "-1", REFERRAL_OFFER_ERRORS.points],
    ["5", "20", "2.5", REFERRAL_OFFER_ERRORS.points],
    ["5", "20", "", REFERRAL_OFFER_ERRORS.points],
    ["10", "5", "100", REFERRAL_OFFER_ERRORS.discountAboveMinimum],
    ["1", "0", "100", REFERRAL_OFFER_ERRORS.discountAboveMinimum],
  ])("refuses %j / %j / %j", (discount, minOrder, points, error) => {
    expect(parseReferralOffer(form(discount, minOrder, points))).toEqual({ ok: false, error });
  });

  it("states the messages exactly", () => {
    expect(REFERRAL_OFFER_ERRORS).toEqual({
      discount: "Enter a discount from £1.00 to £20.00.",
      minOrder: "Enter a minimum order from £0.00 to £100.00.",
      points: "Enter bonus points from 0 to 1,000.",
      discountAboveMinimum: "The discount can't be more than the minimum order.",
    });
  });
});

describe("saveReferralOffer (R4)", () => {
  beforeEach(() => {
    requireVendorRole.mockReset();
    setReferralOfferService.mockReset();
  });

  it("refuses a non-ADMIN and writes nothing", async () => {
    requireVendorRole.mockResolvedValue({ ok: false, status: 403 });
    const state = await saveReferralOffer(initialReferralOfferFormState, form("3", "15", "50"));
    expect(state).toEqual({
      error: "You don't have permission to change this store's referral offer.",
      saved: false,
      codesUpdated: 0,
    });
    expect(setReferralOfferService).not.toHaveBeenCalled();
  });

  it("refuses an invalid offer and writes nothing", async () => {
    requireVendorRole.mockResolvedValue({ ok: true, vendorId: "vendor-a" });
    const state = await saveReferralOffer(initialReferralOfferFormState, form("10", "5", "50"));
    expect(state.error).toBe(REFERRAL_OFFER_ERRORS.discountAboveMinimum);
    expect(setReferralOfferService).not.toHaveBeenCalled();
  });

  it("saves for the admin's own vendor and reports the codes updated", async () => {
    requireVendorRole.mockResolvedValue({ ok: true, vendorId: "vendor-a" });
    setReferralOfferService.mockResolvedValue({ ok: true, codesUpdated: 4 });
    const state = await saveReferralOffer(initialReferralOfferFormState, form("3", "15", "50"));
    expect(state).toEqual({ error: null, saved: true, codesUpdated: 4 });
    expect(setReferralOfferService).toHaveBeenCalledWith("vendor-a", {
      discountPence: 300,
      minOrderPence: 1500,
      rewardPoints: 50,
    });
  });

  it("reports a store with no settings record", async () => {
    requireVendorRole.mockResolvedValue({ ok: true, vendorId: "vendor-a" });
    setReferralOfferService.mockResolvedValue({ ok: false, reason: "NO_CONFIG" });
    const state = await saveReferralOffer(initialReferralOfferFormState, form("3", "15", "50"));
    expect(state).toEqual({
      error: "This store has no settings record yet.",
      saved: false,
      codesUpdated: 0,
    });
  });
});

describe("getReferralOffer / setReferralOffer (R2) — the query shapes", () => {
  it("reads the store's own offer, and the defaults when it has no settings row", async () => {
    const findUnique = vi.fn().mockResolvedValueOnce({
      referralDiscountPence: 300,
      referralMinOrderPence: 1500,
      referralRewardPoints: 50,
    });
    const db = { vendorConfig: { findUnique } } as never;
    await expect(getReferralOffer(db, "vendor-a")).resolves.toEqual({
      discountPence: 300,
      minOrderPence: 1500,
      rewardPoints: 50,
    });
    expect(findUnique.mock.calls[0][0].where).toEqual({ vendorId: "vendor-a" });
    findUnique.mockResolvedValueOnce(null);
    await expect(getReferralOffer(db, "vendor-a")).resolves.toEqual(DEFAULT_REFERRAL_OFFER);
  });

  function wsClient(configCount: number) {
    const configUpdate = vi.fn(async () => ({ count: configCount }));
    const codesUpdate = vi.fn(async () => ({ count: 7 }));
    const tx = {
      vendorConfig: { updateMany: configUpdate },
      discountCode: { updateMany: codesUpdate },
    };
    const prismaWs = { $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx) } as never;
    return { prismaWs, configUpdate, codesUpdate };
  }

  it("updates this store's settings and only this store's referral codes", async () => {
    const { prismaWs, configUpdate, codesUpdate } = wsClient(1);
    const offer = { discountPence: 300, minOrderPence: 1500, rewardPoints: 50 };
    await expect(setReferralOffer(prismaWs, "vendor-a", offer)).resolves.toEqual({
      ok: true,
      codesUpdated: 7,
    });
    expect(configUpdate).toHaveBeenCalledWith({
      where: { vendorId: "vendor-a" },
      data: { referralDiscountPence: 300, referralMinOrderPence: 1500, referralRewardPoints: 50 },
    });
    expect(codesUpdate).toHaveBeenCalledWith({
      where: { vendorId: "vendor-a", referrerUserId: { not: null } },
      data: { value: 300, minSubtotalPence: 1500 },
    });
  });

  it("changes no code when the store has no settings row", async () => {
    const { prismaWs, codesUpdate } = wsClient(0);
    await expect(setReferralOffer(prismaWs, "vendor-x", DEFAULT_REFERRAL_OFFER)).resolves.toEqual({
      ok: false,
      reason: "NO_CONFIG",
    });
    expect(codesUpdate).not.toHaveBeenCalled();
  });
});

describe("awardStoreReferralBonus (R7)", () => {
  function tx(rewardPoints: number | null) {
    const findUnique = vi.fn(async () =>
      rewardPoints === null
        ? null
        : {
            referralDiscountPence: 500,
            referralMinOrderPence: 2000,
            referralRewardPoints: rewardPoints,
          },
    );
    const account = { findUnique: vi.fn(async () => null), create: vi.fn(async () => ({})) };
    return { db: { vendorConfig: { findUnique }, loyaltyAccount: account } as never, account };
  }

  it("awards the store's points", async () => {
    const { db, account } = tx(250);
    await expect(awardStoreReferralBonus(db, "vendor-a", "referrer-1")).resolves.toBe(250);
    expect(account.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        vendorId: "vendor-a",
        userId: "referrer-1",
        balancePoints: 250,
      }),
    });
  });

  it("awards nothing when the store's bonus is 0", async () => {
    const { db, account } = tx(0);
    await expect(awardStoreReferralBonus(db, "vendor-a", "referrer-1")).resolves.toBe(0);
    expect(account.findUnique).not.toHaveBeenCalled();
    expect(account.create).not.toHaveBeenCalled();
  });

  it("awards the default 100 for a store with no settings row", async () => {
    const { db } = tx(null);
    await expect(awardStoreReferralBonus(db, "vendor-a", "referrer-1")).resolves.toBe(100);
  });
});
