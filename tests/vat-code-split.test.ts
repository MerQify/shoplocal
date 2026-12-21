import { describe, expect, it } from "vitest";
import { computeVatBreakdown } from "@/lib/order-totals";

/**
 * #1893 R1, R2 — a discount code's share of the discount reduces the VAT of only the lines it
 * applied to (#1889). Without a split, the result is the pre-#1893 whole-basket proportion.
 */

const Z = { productId: "z", unitPricePence: 2000, quantity: 1, lineTotalPence: 2000, vatRate: 0 };
const S = { productId: "s", unitPricePence: 1000, quantity: 1, lineTotalPence: 1000, vatRate: 20 };

describe("computeVatBreakdown code split (#1893)", () => {
  it("R2: a code on the zero-rated line leaves the standard-rated line's VAT whole", () => {
    expect(
      computeVatBreakdown([Z, S], 200, { codeDiscountPence: 200, eligibleProductIds: ["z"] }),
    ).toEqual({
      zeroRatedNetPence: 1800,
      standardRatedNetPence: 833,
      vatStandardPence: 167,
      vatZeroPence: 0,
      vatTotalPence: 167,
    });
  });

  it("R2: without a split, the same input keeps the whole-basket proportion", () => {
    expect(computeVatBreakdown([Z, S], 200)).toEqual({
      zeroRatedNetPence: 1867,
      standardRatedNetPence: 777,
      vatStandardPence: 156,
      vatZeroPence: 0,
      vatTotalPence: 156,
    });
  });

  it("a code on the standard-rated line reduces only its VAT", () => {
    const r = computeVatBreakdown([Z, S], 100, {
      codeDiscountPence: 100,
      eligibleProductIds: ["s"],
    });
    expect(r.zeroRatedNetPence).toBe(2000);
    expect(r.vatStandardPence).toBe(150); // (1000 − 100) / 6
  });

  it("spreads points (the rest of the discount) over what the code left, in proportion", () => {
    // Code 200 on Z, points 280 over Z 1800 and S 1000: S takes round(1000/2800 × 280) = 100.
    const r = computeVatBreakdown([Z, S], 480, {
      codeDiscountPence: 200,
      eligibleProductIds: ["z"],
    });
    expect(r.zeroRatedNetPence).toBe(1620);
    expect(r.standardRatedNetPence + r.vatStandardPence).toBe(900);
  });

  it("falls back to the whole-basket proportion when no eligible line is in the list", () => {
    expect(
      computeVatBreakdown([Z, S], 200, { codeDiscountPence: 200, eligibleProductIds: ["gone"] }),
    ).toEqual(computeVatBreakdown([Z, S], 200));
  });

  it("is unchanged with no discount", () => {
    expect(
      computeVatBreakdown([Z, S], 0, { codeDiscountPence: 0, eligibleProductIds: ["z"] }),
    ).toEqual(computeVatBreakdown([Z, S], 0));
  });
});
