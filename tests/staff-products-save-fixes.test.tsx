// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const saveProduct = vi.fn();
vi.mock("@/features/admin/catalogue", () => ({
  saveProduct: (...args: unknown[]) => saveProduct(...args),
}));
vi.mock("@/components/staff/ProductImageUploader", () => ({ ProductImageUploader: () => null }));
vi.mock("@/components/staff/ProductImageManager", () => ({ ProductImageManager: () => null }));

import { ProductForm } from "@/components/staff/ProductForm";
import { parseNetContentFields, parseProductForm, type RawForm } from "@/lib/catalogue-form";
import { planBulkAction, type BulkCandidate } from "@/lib/product-restriction";
import { applyBulkAction, previewBulkAction } from "@/lib/repositories/product-restrictions";

/**
 * #1857 — the four staff-products faults the owner reported on 14 Dec 2026. Requirement ids are
 * `specs/2026-12-14-staff-products-save-fixes/requirements.md`.
 */

afterEach(() => {
  cleanup();
  saveProduct.mockReset();
});

const NO_CONFIRMATION = { confirmed: false, reason: null };

function candidate(overrides: Partial<BulkCandidate> = {}): BulkCandidate {
  return {
    id: "p1",
    name: "Yam per kg",
    isActive: true,
    restriction: null,
    stockMode: "TRACKED",
    categoryId: "vegetables",
    ...overrides,
  };
}

describe("bulk Move to Active with a destination category (R1, R2, R5)", () => {
  it("plans an active product in another category as MOVE_CATEGORY", () => {
    const plan = planBulkAction("ENABLE", ["p1"], [candidate()], "STAFF", {
      ...NO_CONFIRMATION,
      destinationCategoryId: "onions",
    });
    expect(plan[0].outcome).toEqual({ kind: "MOVE_CATEGORY" });
  });

  it("leaves an active product already in the destination, or with no destination, unchanged", () => {
    const already = planBulkAction(
      "ENABLE",
      ["p1"],
      [candidate({ categoryId: "onions" })],
      "STAFF",
      {
        ...NO_CONFIRMATION,
        destinationCategoryId: "onions",
      },
    );
    expect(already[0].outcome).toEqual({ kind: "NO_CHANGE" });

    const noDestination = planBulkAction("ENABLE", ["p1"], [candidate()], "STAFF", NO_CONFIRMATION);
    expect(noDestination[0].outcome).toEqual({ kind: "NO_CHANGE" });
  });

  it("never plans a move when the product's category is unknown", () => {
    const plan = planBulkAction("ENABLE", ["p1"], [candidate({ categoryId: undefined })], "STAFF", {
      ...NO_CONFIRMATION,
      destinationCategoryId: "onions",
    });
    expect(plan[0].outcome).toEqual({ kind: "NO_CHANGE" });
  });

  it("still plans an inactive product as ENABLE, and DISABLE ignores the destination", () => {
    const destination = { ...NO_CONFIRMATION, destinationCategoryId: "onions" };
    const inactive = candidate({ isActive: false });
    expect(planBulkAction("ENABLE", ["p1"], [inactive], "STAFF", destination)[0].outcome).toEqual({
      kind: "ENABLE",
    });
    expect(
      planBulkAction("DISABLE", ["p1"], [candidate()], "STAFF", destination)[0].outcome,
    ).toEqual({ kind: "DISABLE" });
  });
});

/** An in-memory stand-in for the transaction client: one vendor's categories and products. */
function fakeDb(options: { categories: string[]; products: Array<Record<string, unknown>> }) {
  const updateMany = vi.fn(
    async ({ where }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      const row = options.products.find((p) => p.id === where.id);
      const matches =
        row !== undefined &&
        where.vendorId === "v1" &&
        Object.entries(where)
          .filter(([key]) => key !== "id" && key !== "vendorId")
          .every(([key, value]) => row[key] === value);
      return { count: matches ? 1 : 0 };
    },
  );
  const tx = {
    category: {
      findFirst: vi.fn(async ({ where }: { where: { id: string; vendorId: string } }) =>
        where.vendorId === "v1" && options.categories.includes(where.id) ? { id: where.id } : null,
      ),
    },
    product: {
      findMany: vi.fn(async () =>
        options.products.map((p) => ({ ...p, inventory: { stockMode: "TRACKED" } })),
      ),
      updateMany,
    },
  };
  const db = { ...tx, $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx) };
  return { db, updateMany };
}

const ACTIVE_YAM = {
  id: "p1",
  name: "Yam per kg",
  isActive: true,
  restriction: null,
  categoryId: "vegetables",
};

describe("bulk move: preview and apply (R1, R3, R4, R6)", () => {
  it("previews the move as a change", async () => {
    const { db } = fakeDb({ categories: ["onions"], products: [ACTIVE_YAM] });
    // @ts-expect-error — a structural fake of the read client
    const plan = await previewBulkAction(db, "v1", "ENABLE", ["p1"], "STAFF", "onions");
    expect(plan[0].outcome).toEqual({ kind: "MOVE_CATEGORY" });
  });

  it("writes only the category, conditional on the product still being active and unrestricted", async () => {
    const { db, updateMany } = fakeDb({ categories: ["onions"], products: [ACTIVE_YAM] });
    const result = await applyBulkAction(
      // @ts-expect-error — a structural fake of the WebSocket client
      db,
      "v1",
      "ENABLE",
      ["p1"],
      "STAFF",
      "u1",
      { confirmed: false, reason: null, destinationCategoryId: "onions" },
      () => "skipped",
    );
    expect(result.updated.map((line) => line.productId)).toEqual(["p1"]);
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: "p1", vendorId: "v1", restriction: null, isActive: true },
      data: { categoryId: "onions" },
    });
  });

  it("moves nothing when the destination is not this vendor's category", async () => {
    const { db, updateMany } = fakeDb({ categories: [], products: [ACTIVE_YAM] });
    const result = await applyBulkAction(
      // @ts-expect-error — a structural fake of the WebSocket client
      db,
      "v1",
      "ENABLE",
      ["p1"],
      "STAFF",
      "u1",
      { confirmed: false, reason: null, destinationCategoryId: "someone-elses" },
      () => "skipped",
    );
    expect(result.updated).toEqual([]);
    expect(updateMany).not.toHaveBeenCalled();
  });
});

describe("net content with a blank amount (R9, R10, R11)", () => {
  it.each(["KILOGRAM", "LITRE", "EACH"])("treats a blank amount with %s as 1", (unit) => {
    expect(parseNetContentFields({ netContentAmount: "", netContentUnit: unit })).toEqual({
      ok: true,
      value: { netContentAmount: 1, netContentUnit: unit },
    });
  });

  it.each(["GRAM", "MILLILITRE"])("still refuses a blank amount with %s", (unit) => {
    const result = parseNetContentFields({ netContentAmount: "", netContentUnit: unit });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.field).toBe("netContentAmount");
      expect(result.error.message).toMatch(/grams or millilitres/);
    }
  });

  it("keeps the other rules: both blank is none; amount without unit, 0 and 1.5 are refused", () => {
    expect(parseNetContentFields({ netContentAmount: "", netContentUnit: "" })).toEqual({
      ok: true,
      value: { netContentAmount: null, netContentUnit: null },
    });
    expect(parseNetContentFields({ netContentAmount: "500", netContentUnit: "" }).ok).toBe(false);
    expect(parseNetContentFields({ netContentAmount: "0", netContentUnit: "KILOGRAM" }).ok).toBe(
      false,
    );
    expect(parseNetContentFields({ netContentAmount: "1.5", netContentUnit: "KILOGRAM" }).ok).toBe(
      false,
    );
  });
});

describe("unit label (R12)", () => {
  const base: RawForm = {
    name: "Yam per kg",
    categoryId: "vegetables",
    basePrice: "3.99",
    quantity: "5",
    stockMode: "TRACKED",
    lowStockThreshold: "3",
    isActive: "on",
  };

  it("accepts a blank unit label and stores it as an empty string", () => {
    const result = parseProductForm({ ...base, unitLabel: "" });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.unitLabel).toBe("");
  });

  it("renders the unit label input without `required`", () => {
    const { container } = renderForm();
    expect(container.querySelector('input[name="unitLabel"]')?.hasAttribute("required")).toBe(
      false,
    );
  });
});

function renderForm() {
  return render(
    <ProductForm
      product={null}
      categories={[]}
      brands={[]}
      imageUrls={[]}
      labels={{
        halal: false,
        fresh: false,
        organic: false,
        vegetarian: false,
        glutenFree: false,
        hmc: false,
      }}
      attributes={[]}
    />,
  );
}

describe("a refused product save keeps what was typed (R7)", () => {
  it("shows the refusal and leaves every edited field as the staff member left it", async () => {
    saveProduct.mockResolvedValue({
      error:
        "Enter the net content amount for grams or millilitres (for example 500), or clear the unit of measure.",
      field: "netContentAmount",
      saved: false,
    });
    const { container } = renderForm();
    const name = container.querySelector<HTMLInputElement>('input[name="name"]')!;
    const unitLabel = container.querySelector<HTMLInputElement>('input[name="unitLabel"]')!;
    const unit = container.querySelector(
      'select[name="netContentUnit"]',
    ) as unknown as HTMLSelectElement;
    fireEvent.change(name, { target: { value: "Shallot Onion per 1 kg" } });
    fireEvent.change(unitLabel, { target: { value: "per kg" } });
    fireEvent.change(unit, { target: { value: "GRAM" } });

    fireEvent.submit(container.querySelector<HTMLFormElement>("form#product-form")!);

    await screen.findByRole("alert");
    await waitFor(() => expect(saveProduct).toHaveBeenCalledTimes(1));
    expect(container.querySelector<HTMLInputElement>('input[name="name"]')!.value).toBe(
      "Shallot Onion per 1 kg",
    );
    expect(container.querySelector<HTMLInputElement>('input[name="unitLabel"]')!.value).toBe(
      "per kg",
    );
    expect(
      (container.querySelector('select[name="netContentUnit"]') as unknown as HTMLSelectElement)
        .value,
    ).toBe("GRAM");
  });
});

describe("a £0.00 price (#1859 R3, R4)", () => {
  it("shows the out-of-stock notice beside 'Product saved.'", async () => {
    saveProduct.mockResolvedValue({
      error: null,
      field: null,
      saved: true,
      notice: "The price is £0.00, so this product is now out of stock and can't be bought.",
    });
    const { container } = renderForm();
    fireEvent.submit(container.querySelector<HTMLFormElement>("form#product-form")!);
    const status = await screen.findByRole("status");
    expect(status.textContent).toMatch(/Product saved\. The price is £0\.00, so .* out of stock/);
  });

  it("says on the price field that 0.00 makes the product out of stock", () => {
    const { container } = renderForm();
    const price = container.querySelector<HTMLInputElement>('input[name="basePrice"]')!;
    expect(price.parentElement?.textContent).toMatch(/0\.00 makes the product out of stock/);
  });
});
