import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

describe("Staff products sidebar filter layout and sticky action bar", () => {
  const pageSource = read("app/(admin)/staff/products/page.tsx");
  const layoutSource = read("components/staff/ProductCatalogLayout.tsx");
  const barSource = read("components/staff/StickyBulkActionBar.tsx");

  it("selectClass includes w-full and truncate for uniform sizing and clean truncation", () => {
    expect(pageSource).toContain(
      'const selectClass =\n  "w-full truncate rounded-2xl border border-black/10 bg-white px-3 py-2 text-sm font-normal normal-case tracking-normal text-primary";',
    );
  });

  it("renders ProductCatalogLayout full width with the filters in a dialog (#1788 R1, R7, R8)", () => {
    expect(pageSource).toContain("<ProductCatalogLayout");
    expect(pageSource).toContain("activeFilterCount={activeFilterCount}");
    expect(pageSource).toContain("<FilterToggleBtn />");
    expect(layoutSource).not.toContain("<aside");
    expect(layoutSource).not.toContain("Filters hidden to maximise table space");
    expect(layoutSource).not.toContain("Show filter sidebar");
    expect(layoutSource).not.toContain("staff_products_filters_collapsed");
    expect(layoutSource).not.toContain("localStorage");
    expect(layoutSource).toContain('role="dialog"');
    expect(pageSource).toMatch(/<th scope="col" className="w-16 px-2 py-3">\s*Image\s*<\/th>/);
  });

  it("keeps the table's sr-only labels inside its scroller so a phone is not widened (#1788)", () => {
    // Without `relative`, absolutely positioned sr-only labels anchor to <body> past the table's
    // right edge; a 390px phone was laid out 932px wide and every fixed dialog opened off-screen.
    expect(pageSource).toContain('<div className="relative overflow-x-auto">');
    expect(pageSource).not.toContain('<div className="overflow-x-auto">');
  });

  it("houses all 8 filter dimensions within the filters dialog form", () => {
    // Status
    expect(pageSource).toContain('name="status"');
    // Category
    expect(pageSource).toContain('name="category"');
    // Brand
    expect(pageSource).toContain('name="brand"');
    // Restriction
    expect(pageSource).toContain('name="restriction"');
    // Stock
    expect(pageSource).toContain('name="stock"');
    // Needs attention
    expect(pageSource).toContain('name="needs"');
    // Sort
    expect(pageSource).toContain('name="sort"');
    // Per page
    expect(pageSource).toContain('name="perPage"');
    // Apply filters
    expect(pageSource).toContain("Apply filters");
  });

  it("displays compact Age Restricted badge under product name instead of bulky status column banner", () => {
    // Product column contains Age Restricted pill with tooltip
    expect(pageSource).toContain('product.restriction === "AGE_RESTRICTED"');
    expect(pageSource).toContain("Age Restricted");
    expect(pageSource).toContain('title="Cannot currently be sold online due to age restrictions"');
    // Status column excludes AGE_RESTRICTED to keep rows uncluttered
    expect(pageSource).toContain('product.restriction !== "AGE_RESTRICTED"');
  });

  it("mounts the SelectAllHeaderCheckbox and StickyBulkActionBar", () => {
    expect(pageSource).toContain("<SelectAllHeaderCheckbox />");
    expect(pageSource).toContain("<StickyBulkActionBar");
    expect(pageSource).toContain("categories={categories}");
    expect(pageSource).toContain("lowStockDefault={lowStockDefault}");
    expect(pageSource).toContain("isStoreAdmin={isStoreAdmin}");
  });

  it("StickyBulkActionBar applies low-stock alert threshold to selected products", () => {
    expect(barSource).toContain("Low-stock alert:");
    expect(barSource).toContain('name="lowStockThreshold"');
    expect(barSource).toContain("Apply to selected");
    expect(barSource).toContain("bulkSetLowStockThresholdAction");
  });

  it("Product drilldown edit page includes back navigation and 2-column responsive layout", () => {
    const editPageSource = read("app/(admin)/staff/products/[id]/page.tsx");
    expect(editPageSource).toContain('<PageContainer width="wide"');
    expect(editPageSource).toContain("Back to products");
    expect(editPageSource).toContain('href="/staff/products"');
    expect(editPageSource).toContain('<Icon name="arrow-left"');

    const formSource = read("components/staff/ProductForm.tsx");
    expect(formSource).toContain("grid-cols-1");
    expect(formSource).toContain("lg:grid-cols-12");
    expect(formSource).toContain("lg:col-span-8");
    expect(formSource).toContain("lg:col-span-4");
    expect(formSource).toContain('id="product-form"');
    expect(formSource).toContain('form="product-form"');
  });

  it("renders low-stock default form inside a popover for store admins for store-wide default", () => {
    expect(pageSource).toContain('const isStoreAdmin = auth.via !== "STAFF";');
    expect(pageSource).toContain("<LowStockDefaultForm current={lowStockDefault} />");
    expect(pageSource).toContain("Low-stock default: {lowStockDefault}");
  });

  it("renders quantity input for all products so untracked items can also be edited and tracked", () => {
    expect(pageSource).toContain('placeholder={tracked ? "0" : "—"}');
    expect(pageSource).toContain("STOCK_MODE_LABELS[product.stockMode]");
  });
});
