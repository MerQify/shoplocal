import { afterEach, describe, expect, it, vi } from "vitest";

// #1859 — a £0.00 price makes the product out of stock.

const updateProductForVendor = vi.fn();
const createProductForVendor = vi.fn();
vi.mock("@/lib/auth-rbac", () => ({
  requireVendorRole: vi.fn(async () => ({ ok: true, vendorId: "vendor-1" })),
}));
vi.mock("@/lib/db", () => ({ getPrisma: vi.fn(), getPrismaWs: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/cloudflare-metadata", () => ({ invalidateVendorMetadata: vi.fn() }));
vi.mock("@/lib/vendor-service", () => ({
  fetchVendorProfile: vi.fn(async () => ({
    showHalalLabel: true,
    showFreshLabel: true,
    showOrganicLabel: true,
    showVegetarianLabel: true,
    showGlutenFreeLabel: true,
    showHmcCertification: true,
  })),
  saveLowStockDefault: vi.fn(),
}));
vi.mock("@/lib/products-service", () => ({
  bulkSetLowStockThresholds: vi.fn(),
  bulkUpdateProductLabelsAndVisibility: vi.fn(),
  createProductForVendor: (...args: unknown[]) => createProductForVendor(...args),
  updateProductForVendor: (...args: unknown[]) => updateProductForVendor(...args),
}));

import { parseProductForm, type RawForm } from "@/lib/catalogue-form";
import { saveProduct } from "@/features/admin/catalogue";

const base: RawForm = {
  name: "Yam per kg",
  categoryId: "vegetables",
  unitLabel: "",
  basePrice: "3.99",
  quantity: "12",
  stockMode: "INFINITE",
  lowStockThreshold: "4",
  expectedRestockDay: "2026-12-20",
  isActive: "on",
};

function formData(raw: RawForm): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(raw))
    if (typeof value === "string") form.set(key, value);
  return form;
}

afterEach(() => {
  updateProductForVendor.mockReset();
  createProductForVendor.mockReset();
});

describe("parser (R1, R2, R5)", () => {
  it.each(["0", "0.00", "0.001"])("stores a %s price as Tracked with a count of 0", (price) => {
    const result = parseProductForm({ ...base, basePrice: price });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.basePrice).toBe(0);
    expect(result.value.stockMode).toBe("TRACKED");
    expect(result.value.quantity).toBe(0);
  });

  it("keeps everything else that was submitted", () => {
    const result = parseProductForm({ ...base, basePrice: "0" });
    if (!result.ok) throw new Error(result.error.message);
    expect(result.value.isActive).toBe(true);
    expect(result.value.lowStockThreshold).toBe(4);
    expect(result.value.expectedRestockDay).toBe("2026-12-20");
  });

  it.each(["0.01", "3.99"])("leaves stock as submitted for a %s price", (price) => {
    const result = parseProductForm({ ...base, basePrice: price });
    if (!result.ok) throw new Error(result.error.message);
    expect(result.value.stockMode).toBe("INFINITE");
    expect(result.value.quantity).toBe(12);
  });
});

describe("saveProduct (R1, R3)", () => {
  it("writes out of stock and returns a notice for a £0.00 update", async () => {
    updateProductForVendor.mockResolvedValue({ ok: true, id: "p-1" });
    const state = await saveProduct(
      { error: null, field: null, saved: false },
      formData({ ...base, basePrice: "0.00", productId: "p-1" }),
    );
    expect(updateProductForVendor).toHaveBeenCalledWith(
      "vendor-1",
      "p-1",
      expect.objectContaining({ basePrice: 0, stockMode: "TRACKED", quantity: 0 }),
    );
    expect(state.saved).toBe(true);
    expect(state.notice).toMatch(/out of stock/);
  });

  it("returns no notice for a priced product", async () => {
    updateProductForVendor.mockResolvedValue({ ok: true, id: "p-1" });
    const state = await saveProduct(
      { error: null, field: null, saved: false },
      formData({ ...base, productId: "p-1" }),
    );
    expect(updateProductForVendor).toHaveBeenCalledWith(
      "vendor-1",
      "p-1",
      expect.objectContaining({ basePrice: 399, stockMode: "INFINITE", quantity: 12 }),
    );
    expect(state.saved).toBe(true);
    expect(state.notice ?? null).toBeNull();
  });

  it("creates a £0.00 product out of stock", async () => {
    createProductForVendor.mockResolvedValue({ ok: true, id: "p-2" });
    await saveProduct(
      { error: null, field: null, saved: false },
      formData({ ...base, basePrice: "0" }),
    );
    expect(createProductForVendor).toHaveBeenCalledWith(
      "vendor-1",
      expect.objectContaining({ basePrice: 0, stockMode: "TRACKED", quantity: 0 }),
    );
  });
});
