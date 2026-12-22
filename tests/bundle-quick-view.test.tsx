// @vitest-environment jsdom
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QuickViewDrawer } from "@/components/product/QuickViewDrawer";
import {
  QuickViewProvider,
  useQuickView,
  type BundleQuickViewData,
} from "@/components/product/quick-view-context";
import { BundleCard } from "@/components/bundle/BundleCard";
import { bundleAddLabel, type BundleItemInput } from "@/lib/bundle-pricing";

/**
 * #1897 — Value Bundles open in the same Quick View drawer as products (R1-R7). The cart and review
 * actions transitively import `@prisma/client/wasm`, which only Next's webpack build resolves, so
 * `@/lib/db` is mocked like the other card tests.
 */
vi.mock("@/lib/db", () => ({ getPrisma: vi.fn(), getPrismaWs: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/categories",
}));
vi.mock("@/features/reviews/submit-review", () => ({ submitReview: vi.fn() }));
vi.mock("@/features/reviews/delete-review", () => ({ deleteReview: vi.fn() }));
vi.mock("@/features/cart/add-to-cart", () => ({ addToCart: vi.fn() }));
vi.mock("@/features/cart/update-quantity", () => ({ updateQuantity: vi.fn() }));
vi.mock("@/features/cart/add-bundle-to-cart", () => ({ addBundleToCart: vi.fn() }));

function item(overrides: Partial<BundleItemInput> = {}): BundleItemInput {
  return {
    productId: "p-1",
    slug: "item-one",
    name: "Item One",
    unitLabel: "each",
    basePrice: 500,
    originalPrice: null,
    quantity: 4,
    isActive: true,
    stockQuantity: 50,
    tier: null,
    ...overrides,
  };
}

// 4 × £5.00 with a "4 for £18" tier: total £18.00, regular £20.00, saving £2.00.
const withSaving: BundleQuickViewData = {
  id: "bundle-1",
  slug: "saver-pack",
  name: "Saver Pack",
  tagline: "Four for less",
  imageUrl: null,
  altText: null,
  items: [item({ tier: { groupQuantity: 4, groupPricePence: 1800, isActive: true } })],
};

// 2 × £3.00 + 1 × £1.50, no tier: total £7.50, no saving, 3 units.
const noSaving: BundleQuickViewData = {
  id: "bundle-2",
  slug: "plain-pack",
  name: "Plain Pack",
  tagline: null,
  imageUrl: null,
  altText: null,
  items: [
    item({ productId: "p-2", name: "Item Two", basePrice: 300, quantity: 2 }),
    item({ productId: "p-3", name: "Item Three", basePrice: 150, quantity: 1 }),
  ],
};

let api: ReturnType<typeof useQuickView> | null = null;
const keep = (value: ReturnType<typeof useQuickView>) => {
  api = value;
};
/** Hands the latest context value to the test after every render. */
function Capture() {
  const value = useQuickView();
  useEffect(() => keep(value));
  return null;
}

function renderDrawer() {
  return render(
    <QuickViewProvider>
      <Capture />
      <QuickViewDrawer />
    </QuickViewProvider>,
  );
}

let fetchSpy: ReturnType<typeof vi.fn>;
beforeEach(() => {
  api = null;
  fetchSpy = vi.fn(() => new Promise(() => {}));
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("bundleAddLabel (R3, R7)", () => {
  it("reads 'Buy this offer' when there is a saving", () => {
    expect(bundleAddLabel(200, 4)).toBe("Buy this offer");
  });
  it("reads 'Add all N to basket' without a saving", () => {
    expect(bundleAddLabel(0, 3)).toBe("Add all 3 to basket");
  });
});

describe("Quick View context (R1)", () => {
  it("opening a bundle clears the product, and opening a product clears the bundle", () => {
    renderDrawer();
    act(() => api!.openQuickView("some-product"));
    expect(api!.activeSlug).toBe("some-product");

    act(() => api!.openBundleQuickView(withSaving));
    expect(api!.activeBundle).toEqual(withSaving);
    expect(api!.activeSlug).toBeNull();
    expect(api!.initialProduct).toBeNull();
    expect(api!.isOpen).toBe(true);

    act(() => api!.openQuickView("some-product"));
    expect(api!.activeBundle).toBeNull();
    expect(api!.activeSlug).toBe("some-product");
  });

  it("closing clears the bundle", () => {
    renderDrawer();
    act(() => api!.openBundleQuickView(withSaving));
    act(() => api!.closeQuickView());
    expect(api!.isOpen).toBe(false);
    expect(api!.activeBundle).toBeNull();
  });
});

describe("QuickViewDrawer in bundle mode (R2, R3)", () => {
  it("renders a bundle with a saving, and makes no fetch", () => {
    renderDrawer();
    act(() => api!.openBundleQuickView(withSaving));

    const dialog = screen.getByRole("dialog", { name: "Quick View" });
    expect(dialog).toBeTruthy();
    expect(screen.getByRole("heading", { level: 3, name: "Saver Pack" })).toBeTruthy();
    expect(screen.getByText("Four for less")).toBeTruthy();
    expect(screen.getByRole("list", { name: "In this offer" }).textContent).toContain(
      "4 × Item One",
    );
    expect(screen.getByText("£18.00")).toBeTruthy();
    expect(screen.getByText("£20.00").className).toContain("line-through");
    expect(screen.getByText("Save £2.00")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Buy this offer" })).toBeTruthy();
    const hidden = dialog.querySelector<HTMLInputElement>('input[type="hidden"][name="bundleId"]');
    expect(hidden?.value).toBe("bundle-1");
    expect(screen.getByRole("link", { name: "View full details" }).getAttribute("href")).toBe(
      "/bundles/saver-pack",
    );

    expect(screen.queryByText(/Loading product details/)).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("renders a bundle without a saving: no struck price, no 'Save', 'Add all N to basket'", () => {
    renderDrawer();
    act(() => api!.openBundleQuickView(noSaving));

    expect(screen.getByText("£7.50")).toBeTruthy();
    expect(screen.queryByText(/^Save /)).toBeNull();
    expect(document.querySelector(".line-through")).toBeNull();
    expect(screen.getByRole("button", { name: "Add all 3 to basket" })).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("closes on Escape", () => {
    renderDrawer();
    act(() => api!.openBundleQuickView(withSaving));
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("BundleCard Quick View triggers (R4, R5)", () => {
  const props = {
    id: withSaving.id,
    slug: withSaving.slug,
    name: withSaving.name,
    tagline: withSaving.tagline,
    imageKey: null,
    altText: null,
    items: withSaving.items,
    cdnBaseUrl: "https://cdn.example",
  };

  it("renders the mobile eye button, the Quick View button and a real name link", () => {
    const { container } = render(
      <ul>
        <BundleCard {...props} />
      </ul>,
    );
    expect(container.querySelector('[aria-label="Quick view Saver Pack"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: "Quick View" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Saver Pack" }).getAttribute("href")).toBe(
      "/bundles/saver-pack",
    );
  });

  it("opens the bundle in the drawer from each trigger; a modified click is not intercepted", () => {
    render(
      <QuickViewProvider>
        <Capture />
        <ul>
          <BundleCard {...props} />
        </ul>
      </QuickViewProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Quick view Saver Pack" }));
    expect(api!.activeBundle?.id).toBe("bundle-1");
    act(() => api!.closeQuickView());

    fireEvent.click(screen.getByRole("button", { name: "Quick View" }));
    expect(api!.activeBundle?.id).toBe("bundle-1");
    act(() => api!.closeQuickView());

    const link = screen.getByRole("link", { name: "Saver Pack" });
    const ctrl = new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true });
    act(() => {
      link.dispatchEvent(ctrl);
    });
    expect(api!.activeBundle).toBeNull();

    const plain = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    act(() => {
      link.dispatchEvent(plain);
    });
    expect(plain.defaultPrevented).toBe(true);
    expect(api!.activeBundle?.slug).toBe("saver-pack");
  });

  it("has no triggers on the bundle's own page (linkToPage={false})", () => {
    const { container } = render(
      <ul>
        <BundleCard {...props} linkToPage={false} />
      </ul>,
    );
    expect(container.querySelector('[aria-label^="Quick view"]')).toBeNull();
    expect(screen.queryByRole("button", { name: "Quick View" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Saver Pack" })).toBeNull();
    expect(screen.getByText("Saver Pack")).toBeTruthy();
  });
});
