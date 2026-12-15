import { describe, expect, it } from "vitest";
import { batchUnitLabel } from "../scripts/import-catalogue-batch";
import { unitLabelFor } from "@/lib/stock-import/merge";

// #1836 — no loader may write "£0.00" as a unit label: the product card prints the label as is.

describe("import-catalogue-batch unit label (R2)", () => {
  it("is empty for an unpriced item", () => {
    expect(batchUnitLabel(0)).toBe("");
    expect(batchUnitLabel(-1)).toBe("");
  });

  it("is the price for a priced item, as before", () => {
    expect(batchUnitLabel(249)).toBe("£2.49");
  });
});

describe("stock import unitLabelFor (R3)", () => {
  it("is empty for a zero price", () => {
    expect(unitLabelFor(0)).toBe("");
  });

  it("is the price for a positive price, as before", () => {
    expect(unitLabelFor(99)).toBe("£0.99");
  });
});
