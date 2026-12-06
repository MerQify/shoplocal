/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { AdminProductListRow } from "@/lib/repositories/products";

/** #1786 R1–R6, R11, R12a, R17–R18 — the staff products UI, with every server action mocked. */

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  approveProductImage: vi.fn(),
  approveLibraryAction: vi.fn(),
  generateAiImageAction: vi.fn(),
  previewBulkPriceAction: vi.fn(),
  applyBulkPriceAction: vi.fn(),
  assignLibraryAsset: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("@/features/admin/product-image", () => ({
  approveProductImage: mocks.approveProductImage,
}));
vi.mock("@/features/admin/image-library", () => ({
  approveLibraryAction: mocks.approveLibraryAction,
  generateAiImageAction: mocks.generateAiImageAction,
  searchLibraryAction: vi.fn(),
}));
vi.mock("@/components/staff/library-assign", () => ({
  assignLibraryAsset: mocks.assignLibraryAsset,
  libraryContentUrl: (id: string) => `/api/admin/image-library/${id}/content`,
}));
vi.mock("@/components/staff/ProductLibraryPicker", () => ({
  ProductLibraryPicker: () => <div>Choose from gallery</div>,
}));
vi.mock("@/features/admin/bulk-price", () => ({
  previewBulkPriceAction: mocks.previewBulkPriceAction,
  applyBulkPriceAction: mocks.applyBulkPriceAction,
}));
vi.mock("@/features/admin/product-restrictions", () => ({
  bulkProductAction: vi.fn().mockReturnValue({ phase: "idle", error: null }),
}));
vi.mock("@/features/admin/product-quantities", () => ({
  saveBulkQuantities: vi.fn().mockReturnValue({ status: "idle", message: null }),
}));
vi.mock("@/features/admin/catalogue", () => ({
  bulkSetLowStockThresholdAction: vi.fn().mockReturnValue({ status: "idle", message: null }),
  bulkUpdateLabelsAndVisibilityAction: vi.fn().mockReturnValue({ status: "idle", message: null }),
}));

import { BulkConfirmDialog } from "@/components/staff/BulkConfirmDialog";
import { ProductImageQuickView } from "@/components/staff/ProductImageQuickView";
import { BulkPricePanel } from "@/components/staff/BulkPricePanel";
import { StickyBulkActionBar } from "@/components/staff/StickyBulkActionBar";
import { BULK_PRODUCTS_FORM_ID } from "@/lib/product-restriction-form";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("BulkConfirmDialog (R17–R18)", () => {
  const rows = Array.from({ length: 60 }, (_, i) => ({
    id: `p${i}`,
    name: `Item ${i}`,
    change: `${i} → 10`,
  }));

  it("lists 50 rows and counts the rest", () => {
    render(
      <BulkConfirmDialog
        title="Confirm stock counts"
        summary="60 items"
        rows={rows}
        applyLabel="Save 60 counts"
        onApply={() => {}}
        onCancel={() => {}}
      />,
    );
    const dialog = screen.getByRole("dialog", { name: "Confirm stock counts" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(screen.getByText("Item 49")).toBeTruthy();
    expect(screen.queryByText("Item 50")).toBeNull();
    expect(screen.getByText(/and 10 more — all 60 are included/)).toBeTruthy();
  });

  it("Cancel and Escape call only onCancel; Apply calls onApply once", () => {
    const onApply = vi.fn();
    const onCancel = vi.fn();
    render(
      <BulkConfirmDialog
        title="t"
        summary="s"
        rows={rows.slice(0, 2)}
        applyLabel="Apply"
        onApply={onApply}
        onCancel={onCancel}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onApply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply).toHaveBeenCalledTimes(1);
  });
});

describe("ProductImageQuickView (R1–R6)", () => {
  const base = {
    productId: "p1",
    productName: "Tuna – 1kg",
    categoryName: "Frozen Fish",
    imageUrl: "https://cdn.example/products/p1/a.png",
    sourceLabel: "AI generated",
    needsReview: true,
    isStoreAdmin: true,
  };

  it("renders the thumbnail with the CDN src and product alt, and the review marker", () => {
    render(<ProductImageQuickView {...base} />);
    const img = screen.getByRole("img", { name: "Tuna – 1kg" });
    expect(img.getAttribute("src")).toBe(base.imageUrl);
    expect(screen.getByText("Needs review")).toBeTruthy();
  });

  it("renders a No photo placeholder and no marker without an image", () => {
    render(<ProductImageQuickView {...base} imageUrl={null} sourceLabel={null} />);
    expect(screen.getByText("No photo")).toBeTruthy();
    expect(screen.queryByText("Needs review")).toBeNull();
  });

  it("opens a modal dialog named by the product; Escape closes it and returns focus", () => {
    render(<ProductImageQuickView {...base} />);
    const trigger = screen.getByRole("button", { name: /Quick view image for Tuna/ });
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Tuna – 1kg" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(screen.getByText(/Frozen Fish · AI generated/)).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("Approve clears the marker without a reload", async () => {
    mocks.approveProductImage.mockResolvedValue({ ok: true, value: null });
    render(<ProductImageQuickView {...base} />);
    fireEvent.click(screen.getByRole("button", { name: /Quick view image/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Approve image" }));
    });
    expect(mocks.approveProductImage).toHaveBeenCalledWith("p1");
    expect(screen.getByText("Image approved.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve image" })).toBeNull();
  });

  it("shows an Approve error inside the dialog", async () => {
    mocks.approveProductImage.mockResolvedValue({ ok: false, error: "Nope." });
    render(<ProductImageQuickView {...base} />);
    fireEvent.click(screen.getByRole("button", { name: /Quick view image/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Approve image" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("Nope.");
  });

  it("ADMIN: Generate shows a preview and Use this image approves then assigns as primary", async () => {
    mocks.generateAiImageAction.mockResolvedValue({ ok: true, value: { id: "asset-1" } });
    mocks.approveLibraryAction.mockResolvedValue({ ok: true, value: { id: "asset-1" } });
    mocks.assignLibraryAsset.mockResolvedValue({ ok: true, warning: null });
    render(<ProductImageQuickView {...base} />);
    fireEvent.click(screen.getByRole("button", { name: /Quick view image/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Generate with AI" }));
    });
    expect(mocks.generateAiImageAction).toHaveBeenCalledWith(
      expect.objectContaining({ productId: "p1", title: "Tuna – 1kg" }),
    );
    expect(screen.getByRole("img", { name: "AI-generated Tuna – 1kg" })).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Use this image" }));
    });
    expect(mocks.approveLibraryAction).toHaveBeenCalledWith("asset-1");
    expect(mocks.assignLibraryAsset).toHaveBeenCalledWith(
      "asset-1",
      { kind: "product", id: "p1", name: "Tuna – 1kg" },
      "primary",
    );
  });

  it("STAFF: Generate saves to the gallery for an admin and offers no Use button", async () => {
    mocks.generateAiImageAction.mockResolvedValue({ ok: true, value: { id: "asset-2" } });
    render(<ProductImageQuickView {...base} isStoreAdmin={false} />);
    fireEvent.click(screen.getByRole("button", { name: /Quick view image/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Generate with AI" }));
    });
    expect(screen.getByText("Saved to the gallery for an admin to approve.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Use this image" })).toBeNull();
  });

  it("shows a budget refusal and no preview", async () => {
    mocks.generateAiImageAction.mockResolvedValue({
      ok: false,
      status: 429,
      code: "budget",
      message: "Today's AI budget is used up.",
    });
    render(<ProductImageQuickView {...base} />);
    fireEvent.click(screen.getByRole("button", { name: /Quick view image/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Generate with AI" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("Today's AI budget is used up.");
    expect(screen.queryByRole("img", { name: /AI-generated/ })).toBeNull();
  });
});

describe("BulkPricePanel (R11, R12a, R13)", () => {
  it("disables 'Selected items' with nothing selected and refuses over 2,000", () => {
    render(
      <BulkPricePanel selectedIds={[]} filteredTotal={2500} filterQuery="" onClose={() => {}} />,
    );
    const selected = screen.getByLabelText("Selected items (0)") as HTMLInputElement;
    expect(selected.disabled).toBe(true);
    expect(screen.getByText("Narrow the filters to 2,000 items or fewer.")).toBeTruthy();
  });

  it("previews with warnings, then applies the previewed prices", async () => {
    mocks.previewBulkPriceAction.mockResolvedValue({
      ok: true,
      total: 2,
      items: [
        {
          productId: "a",
          name: "Rice",
          currentPence: 249,
          newPence: 274,
          skipReason: null,
          warnings: [{ kind: "PROMOTION", headline: "Winter deals" }],
        },
        {
          productId: "b",
          name: "Oil",
          currentPence: 100,
          newPence: 110,
          skipReason: null,
          warnings: [],
        },
      ],
    });
    mocks.applyBulkPriceAction.mockResolvedValue({ ok: true, updated: 2, skipped: 0 });
    render(
      <BulkPricePanel
        selectedIds={["a", "b"]}
        filteredTotal={40}
        filterQuery="status=active"
        onClose={() => {}}
      />,
    );
    fireEvent.change(screen.getByLabelText("How to change it"), {
      target: { value: "INCREASE_PERCENT" },
    });
    fireEvent.change(screen.getByLabelText("Percentage"), { target: { value: "10" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Preview changes" }));
    });
    expect(mocks.previewBulkPriceAction).toHaveBeenCalledWith({
      mode: "INCREASE_PERCENT",
      value: "10",
      scope: "SELECTED",
      productIds: ["a", "b"],
      filterQuery: undefined,
    });
    expect(screen.getByText("£2.49 → £2.74")).toBeTruthy();
    expect(screen.getByText(/in promotion “Winter deals”/)).toBeTruthy();
    const apply = screen.getByRole("button", {
      name: "Apply to 2 items (1 with offers or promotions)",
    });
    await act(async () => {
      fireEvent.click(apply);
    });
    expect(mocks.applyBulkPriceAction).toHaveBeenCalledWith({
      mode: "INCREASE_PERCENT",
      value: "10",
      items: [
        { productId: "a", expectedPence: 249 },
        { productId: "b", expectedPence: 100 },
      ],
    });
    expect(screen.getByText("2 prices updated, 0 skipped")).toBeTruthy();
  });
});

describe("StickyBulkActionBar confirmations (R17–R18)", () => {
  const product = (id: string, name: string, threshold: number): AdminProductListRow => ({
    id,
    name,
    slug: id,
    basePrice: 100,
    originalPrice: null,
    plu: null,
    isActive: true,
    categoryName: "C",
    imageNeedsReview: false,
    brandName: null,
    restriction: null,
    stockMode: "TRACKED",
    quantity: 5,
    lowStockThreshold: threshold,
    tier: null,
    isHalal: false,
    isFresh: false,
    isOrganic: false,
    isVegetarian: false,
    isGlutenFree: false,
    isFeatured: false,
    allowsCustomNote: false,
    primaryImage: null,
  });

  it("asks before saving a low-stock alert; Cancel leaves the form unsubmitted", () => {
    const submitted = vi.fn((e: Event) => e.preventDefault());
    render(
      <div>
        <StickyBulkActionBar products={[product("p1", "Rice", 3)]} />
        <input type="checkbox" name="productId" value="p1" form={BULK_PRODUCTS_FORM_ID} />
      </div>,
    );
    fireEvent.click(screen.getByRole("checkbox"));
    const input = screen.getByLabelText("Low-stock alert:") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "7" } });
    const form = input.form!;
    form.addEventListener("submit", submitted);
    fireEvent.submit(form);
    const dialog = screen.getByRole("dialog", { name: "Confirm low-stock alert" });
    expect(dialog.textContent).toContain("Rice");
    expect(dialog.textContent).toContain("3 → 7");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    // Only the first, intercepted submit reached the form; nothing was re-submitted.
    expect(submitted).toHaveBeenCalledTimes(1);
    expect(input.value).toBe("7");
  });

  it("Apply re-submits the same form exactly once", () => {
    render(
      <div>
        <StickyBulkActionBar products={[product("p1", "Rice", 3)]} />
        <input type="checkbox" name="productId" value="p1" form={BULK_PRODUCTS_FORM_ID} />
      </div>,
    );
    fireEvent.click(screen.getByRole("checkbox"));
    const input = screen.getByLabelText("Low-stock alert:") as HTMLInputElement;
    const form = input.form!;
    const requestSubmit = vi.fn();
    form.requestSubmit = requestSubmit;
    fireEvent.submit(form);
    fireEvent.click(screen.getByRole("button", { name: "Apply to 1 item" }));
    expect(requestSubmit).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("offers Change price in the bar", () => {
    render(
      <div>
        <StickyBulkActionBar products={[product("p1", "Rice", 3)]} filteredTotal={12} />
        <input type="checkbox" name="productId" value="p1" form={BULK_PRODUCTS_FORM_ID} />
      </div>,
    );
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Change price" }));
    expect(screen.getByRole("dialog", { name: "Change price" })).toBeTruthy();
    expect(screen.getByLabelText("All items matching the current filters (12)")).toBeTruthy();
  });
});
