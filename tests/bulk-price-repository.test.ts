import { describe, expect, it, vi } from "vitest";
import {
  BULK_PRICE_STALE_ERROR,
  bulkSetProductPrices,
  previewBulkPriceChange,
} from "@/lib/repositories/products";
import { deriveUnitPricePenceForSort } from "@/components/product/unit-price";

/** #1786 R12–R15, R12a — the bulk price preview and apply, with no database. */

const now = new Date("2026-11-29T12:00:00Z");

function previewRow(over: Partial<Record<string, unknown>> = {}) {
  return {
    id: "a",
    name: "Item A",
    basePrice: 249,
    originalPrice: null,
    priceTier: null,
    promotions: [],
    bundleItems: [],
    ...over,
  };
}

function fakeReader(rows: ReturnType<typeof previewRow>[], total = rows.length) {
  const product = {
    count: vi.fn(async () => total),
    findMany: vi.fn(async () => rows),
    update: vi.fn(),
  };
  return {
    client: { product, inventory: { fields: { lowStockThreshold: {} } } } as never,
    product,
  };
}

describe("previewBulkPriceChange (#1786 R12, R12a)", () => {
  it("computes current → new for each item and writes nothing", async () => {
    const { client, product } = fakeReader([previewRow()]);
    const result = await previewBulkPriceChange(
      client,
      "vendor-1",
      { mode: "INCREASE_PERCENT", value: 100 },
      { kind: "SELECTED", productIds: ["a"] },
      now,
    );
    expect(result).toEqual({
      ok: true,
      total: 1,
      items: [
        {
          productId: "a",
          name: "Item A",
          currentPence: 249,
          newPence: 274,
          skipReason: null,
          warnings: [],
        },
      ],
    });
    expect(product.update).not.toHaveBeenCalled();
    // Vendor-scoped, and the selection is de-duplicated.
    expect(product.count).toHaveBeenCalledWith({
      where: { vendorId: "vendor-1", id: { in: ["a"] } },
    });
  });

  it("lists an item the rule would take to £0 as skipped", async () => {
    const { client } = fakeReader([previewRow({ basePrice: 50 })]);
    const result = await previewBulkPriceChange(
      client,
      "vendor-1",
      { mode: "DECREASE_AMOUNT", value: 50 },
      { kind: "SELECTED", productIds: ["a"] },
      now,
    );
    expect(result.ok && result.items[0]).toMatchObject({ newPence: null });
    expect(result.ok && result.items[0].skipReason).toMatch(/£0\.00 or less/);
  });

  it("names offers, multibuys, promotions and bundles", async () => {
    const { client, product } = fakeReader([
      previewRow({
        basePrice: 200,
        originalPrice: 300,
        priceTier: { groupQuantity: 3, groupPricePence: 500, isActive: true },
        promotions: [{ headline: "Winter deals" }],
        bundleItems: [{ bundle: { name: "Curry night" } }],
      }),
    ]);
    const result = await previewBulkPriceChange(
      client,
      "vendor-1",
      { mode: "SET", value: 160 },
      { kind: "SELECTED", productIds: ["a"] },
      now,
    );
    expect(result.ok && result.items[0].warnings).toEqual([
      { kind: "OFFER", originalPrice: 300, ends: false },
      // 3 × 160 = 480 ≤ 500: the multibuy no longer saves anything.
      { kind: "MULTIBUY", groupQuantity: 3, groupPricePence: 500, noLongerSaving: true },
      { kind: "PROMOTION", headline: "Winter deals" },
      { kind: "BUNDLE", name: "Curry night" },
    ]);
    // Only active, in-date promotions and active bundles are read.
    const select = (
      product.findMany.mock.calls[0] as unknown as [{ select: Record<string, any> }]
    )[0].select;
    expect(select.promotions.where).toEqual({
      isActive: true,
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      ],
    });
    expect(select.bundleItems.where).toEqual({ bundle: { isActive: true } });
  });

  it("marks an offer that ends, and ignores an inactive multibuy", async () => {
    const { client } = fakeReader([
      previewRow({
        basePrice: 200,
        originalPrice: 300,
        priceTier: { groupQuantity: 3, groupPricePence: 500, isActive: false },
      }),
    ]);
    const result = await previewBulkPriceChange(
      client,
      "vendor-1",
      { mode: "SET", value: 300 },
      { kind: "SELECTED", productIds: ["a"] },
      now,
    );
    expect(result.ok && result.items[0].warnings).toEqual([
      { kind: "OFFER", originalPrice: 300, ends: true },
    ]);
  });

  it("refuses more than 2,000 items without reading them", async () => {
    const { client, product } = fakeReader([], 2001);
    const result = await previewBulkPriceChange(
      client,
      "vendor-1",
      { mode: "SET", value: 100 },
      { kind: "FILTERED", filters: { isActive: true } },
      now,
    );
    expect(result).toEqual({
      ok: false,
      error: "Narrow the filters to 2,000 items or fewer.",
      total: 2001,
    });
    expect(product.findMany).not.toHaveBeenCalled();
  });

  it("scopes a FILTERED preview to the vendor and the list's filters", async () => {
    const { client, product } = fakeReader([previewRow()]);
    await previewBulkPriceChange(
      client,
      "vendor-1",
      { mode: "SET", value: 100 },
      { kind: "FILTERED", filters: { isActive: true, needs: "review" } },
      now,
    );
    const where = JSON.stringify(
      (product.count.mock.calls[0] as unknown as [{ where: unknown }])[0].where,
    );
    expect(where).toContain('"vendorId":"vendor-1"');
    expect(where).toContain('"isActive":true');
    expect(where).toContain('"imageNeedsReview":true');
  });
});

describe("bulkSetProductPrices (#1786 R13–R15)", () => {
  function fakeWs(
    rows: {
      id: string;
      basePrice: number;
      originalPrice: number | null;
      netContentAmount: number | null;
      netContentUnit: string | null;
      manuallyEditedFields: string[];
    }[],
  ) {
    const tx = {
      product: { findMany: vi.fn(async () => rows), update: vi.fn(async () => ({})) },
    };
    const $transaction = vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx));
    return { client: { $transaction } as never, tx, $transaction };
  }

  const row = (over: Partial<Parameters<typeof fakeWs>[0][number]> = {}) => ({
    id: "a",
    basePrice: 249,
    originalPrice: null,
    netContentAmount: 500,
    netContentUnit: "GRAM",
    manuallyEditedFields: ["name"],
    ...over,
  });

  it("writes the new price, unit price and manual-edit flag in one transaction", async () => {
    const { client, tx, $transaction } = fakeWs([row()]);
    const result = await bulkSetProductPrices(
      client,
      "vendor-1",
      { mode: "INCREASE_PERCENT", value: 100 },
      [{ productId: "a", expectedPence: 249 }],
    );
    expect(result).toEqual({ ok: true, updated: 1, skipped: 0 });
    expect($transaction).toHaveBeenCalledTimes(1);
    const data = (
      tx.product.update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }]
    )[0].data;
    expect(data).toMatchObject({
      basePrice: 274,
      unitPricePencePerBaseUnit: deriveUnitPricePenceForSort(274, { amount: 500, unit: "GRAM" }),
      originalPrice: null,
      isManuallyEdited: true,
    });
    expect(data.manuallyEditedFields).toEqual(["name", "basePrice"]);
    expect(tx.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { vendorId: "vendor-1", id: { in: ["a"] } } }),
    );
  });

  it("writes nothing when a price moved since the preview", async () => {
    const { client, tx } = fakeWs([row({ basePrice: 260 })]);
    const result = await bulkSetProductPrices(client, "vendor-1", { mode: "SET", value: 300 }, [
      { productId: "a", expectedPence: 249 },
    ]);
    expect(result).toEqual({ ok: false, error: BULK_PRICE_STALE_ERROR });
    expect(tx.product.update).not.toHaveBeenCalled();
  });

  it("writes nothing when an item is not this vendor's", async () => {
    const { client, tx } = fakeWs([row()]);
    const result = await bulkSetProductPrices(client, "vendor-1", { mode: "SET", value: 300 }, [
      { productId: "a", expectedPence: 249 },
      { productId: "other-vendor", expectedPence: 100 },
    ]);
    expect(result).toEqual({ ok: false, error: BULK_PRICE_STALE_ERROR });
    expect(tx.product.update).not.toHaveBeenCalled();
  });

  it("clears a was-price the new price reaches, and keeps one it stays below", async () => {
    const ends = fakeWs([row({ basePrice: 250, originalPrice: 300 })]);
    await bulkSetProductPrices(ends.client, "vendor-1", { mode: "SET", value: 300 }, [
      { productId: "a", expectedPence: 250 },
    ]);
    expect(
      (ends.tx.product.update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0]
        .data.originalPrice,
    ).toBeNull();

    const keeps = fakeWs([row({ basePrice: 250, originalPrice: 300 })]);
    await bulkSetProductPrices(keeps.client, "vendor-1", { mode: "SET", value: 280 }, [
      { productId: "a", expectedPence: 250 },
    ]);
    expect(
      (keeps.tx.product.update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0]
        .data.originalPrice,
    ).toBe(300);
  });

  it("skips an item the rule cannot take and still applies the rest", async () => {
    const { client, tx } = fakeWs([
      row({ id: "a", basePrice: 50 }),
      row({ id: "b", basePrice: 500 }),
    ]);
    const result = await bulkSetProductPrices(
      client,
      "vendor-1",
      { mode: "DECREASE_AMOUNT", value: 100 },
      [
        { productId: "a", expectedPence: 50 },
        { productId: "b", expectedPence: 500 },
      ],
    );
    expect(result).toEqual({ ok: true, updated: 1, skipped: 1 });
    expect(tx.product.update).toHaveBeenCalledTimes(1);
  });
});
