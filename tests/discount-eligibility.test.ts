import { describe, expect, it } from "vitest";
import {
  evaluateLineEligibility,
  type EligibilityProduct,
  type LineEligibilityInput,
  type PromotionTarget,
} from "@/lib/discount-eligibility";
import { evaluateCode } from "@/lib/discounts";

/**
 * #1889 R1, R2, R8, R9 — which lines a code may take money off. The repository wiring is in
 * tests/discounts-preview.test.ts.
 */

const NOW = new Date("2026-12-20T12:00:00Z");
const product = (categoryId: string, o: Partial<EligibilityProduct> = {}): EligibilityProduct => ({
  basePrice: 100,
  originalPrice: null,
  categoryId,
  parentCategoryId: null,
  ...o,
});
const target = (o: Partial<PromotionTarget> = {}): PromotionTarget => ({
  productId: null,
  categoryId: null,
  bundleId: null,
  ...o,
});

const products = new Map<string, EligibilityProduct>([
  ["full-a", product("cat-a", { basePrice: 2000 })], // £20.00 each
  ["full-b", product("cat-b", { basePrice: 1000 })], // £10.00 each
  ["was", product("cat-b", { basePrice: 1000, originalPrice: 1250 })],
  ["multi", product("cat-b", { basePrice: 500 })], // charged "4 for £18"
  ["dept-d", product("cat-d", { basePrice: 1000 })],
  ["child-d", product("cat-d-child", { basePrice: 1000, parentCategoryId: "cat-d" })],
  ["bundle-x", product("cat-b", { basePrice: 1000 })],
]);

function run(o: Partial<LineEligibilityInput> & Pick<LineEligibilityInput, "lines">) {
  return evaluateLineEligibility({
    products,
    ownPromotions: [],
    otherPromotions: [],
    bundleProducts: new Map([["bundle-1", ["bundle-x"]]]),
    ...o,
  });
}

/** R8 — a store-wide 10% code's discount for this eligibility, or the refusal reason. */
function tenPercent(
  eligibility: ReturnType<typeof run>,
  subtotalPence: number,
  minSubtotalPence = 0,
) {
  const evaluation = evaluateCode({
    kind: "PERCENTAGE",
    value: 1000,
    minSubtotalPence,
    startsAt: new Date("2026-01-01"),
    endsAt: null,
    remainingRedemptions: null,
    maxPerCustomer: null,
    isActive: true,
    restrictedToUserId: null,
    subtotalPence,
    deliveryFeePence: 300,
    userId: null,
    customerUseCount: 0,
    now: NOW,
    eligibleSubtotalPence: eligibility.eligibleSubtotalPence,
  });
  if (evaluation.ok) return evaluation.discountPence;
  return evaluation.reason === "NO_ELIGIBLE_ITEMS" && eligibility.inScopeCount > 0
    ? "ALREADY_DISCOUNTED"
    : evaluation.reason;
}

const line = (productId: string, quantity: number, lineTotalPence: number) => ({
  productId,
  quantity,
  lineTotalPence,
});

describe("evaluateLineEligibility (#1889 R1)", () => {
  it("gives each skipped line its reason, in rule order", () => {
    const result = run({
      ownPromotions: [target({ categoryId: "cat-b" })],
      otherPromotions: [target({ categoryId: "cat-d" })],
      lines: [
        line("full-a", 1, 2000),
        line("was", 1, 1000),
        line("multi", 4, 1800),
        line("full-b", 1, 1000),
      ],
    });
    expect(result.lines).toEqual([
      { productId: "full-a", eligible: false, reason: "out-of-scope" },
      { productId: "was", eligible: false, reason: "was-price" },
      { productId: "multi", eligible: false, reason: "multi-buy" },
      { productId: "full-b", eligible: true },
    ]);
    expect(result.eligibleSubtotalPence).toBe(1000);
    expect(result.inScopeCount).toBe(3);
  });

  it("treats a product missing from the facts as out of scope", () => {
    const result = run({ lines: [line("gone", 1, 500)] });
    expect(result.lines[0]).toEqual({ productId: "gone", eligible: false, reason: "out-of-scope" });
    expect(result.inScopeCount).toBe(0);
  });

  it("is not a was-price when originalPrice is at or below basePrice", () => {
    const result = run({
      products: new Map([["p", product("c", { basePrice: 1000, originalPrice: 1000 })]]),
      lines: [line("p", 1, 1000)],
    });
    expect(result.eligibleSubtotalPence).toBe(1000);
  });

  it("ignores store-wide promotions of other codes", () => {
    const result = run({ otherPromotions: [target()], lines: [line("full-a", 1, 2000)] });
    expect(result.eligibleSubtotalPence).toBe(2000);
  });
});

describe("code scope (#1889 R2)", () => {
  const basket = [line("full-a", 1, 2000), line("dept-d", 1, 1000), line("child-d", 1, 1000)];

  it("is store-wide with no own promotion, or with a store-wide one", () => {
    expect(run({ lines: basket }).eligibleSubtotalPence).toBe(4000);
    expect(
      run({ ownPromotions: [target({ categoryId: "cat-a" }), target()], lines: basket })
        .eligibleSubtotalPence,
    ).toBe(4000);
  });

  it("narrows to a product target", () => {
    expect(
      run({ ownPromotions: [target({ productId: "full-a" })], lines: basket })
        .eligibleSubtotalPence,
    ).toBe(2000);
  });

  it("narrows to a department, child categories included", () => {
    expect(
      run({ ownPromotions: [target({ categoryId: "cat-d" })], lines: basket })
        .eligibleSubtotalPence,
    ).toBe(2000);
  });

  it("narrows to a bundle's constituent products", () => {
    const result = run({
      ownPromotions: [target({ bundleId: "bundle-1" })],
      lines: [line("bundle-x", 1, 1000), line("full-a", 1, 2000)],
    });
    expect(result.eligibleSubtotalPence).toBe(1000);
  });
});

describe("worked examples, store-wide 10% code (#1889 R8)", () => {
  it("(a) full-price lines only: £3.00", () => {
    const e = run({ lines: [line("full-a", 1, 2000), line("full-b", 1, 1000)] });
    expect(tenPercent(e, 3000)).toBe(300);
  });

  it("(b) a was-price line is skipped: £2.00", () => {
    const e = run({ lines: [line("full-a", 1, 2000), line("was", 1, 1000)] });
    expect(tenPercent(e, 3000)).toBe(200);
  });

  it("(c) a multi-buy line is skipped: £2.00", () => {
    const e = run({ lines: [line("full-a", 1, 2000), line("multi", 4, 1800)] });
    expect(tenPercent(e, 3800)).toBe(200);
  });

  it("(d) a line in another coded promotion's department is skipped: £2.00", () => {
    const e = run({
      otherPromotions: [target({ categoryId: "cat-d" })],
      lines: [line("full-a", 1, 2000), line("dept-d", 1, 1000)],
    });
    expect(tenPercent(e, 3000)).toBe(200);
  });

  it("(e) only discounted lines: ALREADY_DISCOUNTED", () => {
    const e = run({ lines: [line("was", 1, 1000), line("multi", 4, 1800)] });
    expect(tenPercent(e, 2800)).toBe("ALREADY_DISCOUNTED");
  });

  it("(f) a £25.00 minimum is judged on the £20.00 eligible part of £30.00: BELOW_MINIMUM", () => {
    const e = run({ lines: [line("full-a", 1, 2000), line("was", 1, 1000)] });
    expect(tenPercent(e, 3000, 2500)).toBe("BELOW_MINIMUM");
  });
});

describe("own target wins over another promotion (#1889 R9)", () => {
  const other = [target({ categoryId: "cat-d" })];

  it("a code whose own promotion targets the department still applies there", () => {
    const e = run({
      ownPromotions: [target({ categoryId: "cat-d" })],
      otherPromotions: other,
      lines: [line("dept-d", 1, 1000)],
    });
    expect(e.eligibleSubtotalPence).toBe(1000);
  });

  it("any other store-wide code skips that line", () => {
    const e = run({ otherPromotions: other, lines: [line("dept-d", 1, 1000)] });
    expect(e.lines[0]).toEqual({ productId: "dept-d", eligible: false, reason: "other-promotion" });
  });
});
