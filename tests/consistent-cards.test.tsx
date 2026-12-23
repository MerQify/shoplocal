// @vitest-environment jsdom
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QuickViewDrawer } from "@/components/product/QuickViewDrawer";
import {
  QuickViewProvider,
  useQuickView,
  type BundleQuickViewData,
  type DealQuickViewData,
} from "@/components/product/quick-view-context";
import { DealCard } from "@/components/promotions/DealCard";
import { PromotionWidget } from "@/components/promotions/PromotionWidget";
import { DEAL_BUTTON_CLASSES } from "@/lib/deal-button";
import { EXCLUDES_OFFERS_NOTE } from "@/lib/discount-eligibility";
import type { DealCard as DealCardData, WidgetPromotion } from "@/lib/promotion-widget";

/**
 * #1904 — deal cards and the Ending Soon panel use the product card's shell and the same Quick View
 * (R1-R7). The cart and review actions transitively import `@prisma/client/wasm`, so `@/lib/db` is
 * mocked like the other card tests.
 */
vi.mock("@/lib/db", () => ({ getPrisma: vi.fn(), getPrismaWs: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/",
}));
vi.mock("@/features/reviews/submit-review", () => ({ submitReview: vi.fn() }));
vi.mock("@/features/reviews/delete-review", () => ({ deleteReview: vi.fn() }));
vi.mock("@/features/cart/add-to-cart", () => ({ addToCart: vi.fn() }));
vi.mock("@/features/cart/update-quantity", () => ({ updateQuantity: vi.fn() }));
vi.mock("@/features/cart/add-bundle-to-cart", () => ({ addBundleToCart: vi.fn() }));

function deal(overrides: Partial<WidgetPromotion> = {}): WidgetPromotion {
  return {
    id: "deal-1",
    headline: "Fresh Meat Sale",
    subtitle: "Get the best quality frozen meat at unbeatable prices, all year round.",
    badgeText: "Top Seller",
    ctaLabel: "Shop Deal",
    href: "/categories/halal-meat",
    imageUrl: "https://cdn.example/promotions/meat.webp",
    altText: "Frozen meat",
    addMoreLabel: "Add £4.00 more to use this deal",
    excludesOffers: true,
    urgency: "within-week",
    urgencyLabel: "Ends Within a Week!",
    endsLabel: "Ends Sat 26 Dec, 11:59 pm",
    fingerprint: "fp-1",
    ...overrides,
  };
}

let api: ReturnType<typeof useQuickView> | null = null;
const keep = (value: ReturnType<typeof useQuickView>) => {
  api = value;
};
function Capture() {
  const value = useQuickView();
  useEffect(() => keep(value));
  return null;
}

let fetchSpy: ReturnType<typeof vi.fn>;
beforeEach(() => {
  api = null;
  sessionStorage.clear();
  fetchSpy = vi.fn(() => new Promise(() => {}));
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const bundle: BundleQuickViewData = {
  id: "b-1",
  slug: "pack",
  name: "Pack",
  tagline: null,
  imageUrl: null,
  altText: null,
  items: [],
};
const dealData: DealQuickViewData = {
  id: "deal-1",
  headline: "Fresh Meat Sale",
  subtitle: "Full summary text that the card clamps but the drawer shows in full.",
  badgeText: "Top Seller",
  urgency: "within-week",
  ctaLabel: "Shop Deal",
  href: "/categories/halal-meat",
  imageUrl: null,
  altText: null,
  endsLabel: "Ends Sat 26 Dec, 11:59 pm",
  addMoreLabel: "Add £4.00 more to use this deal",
  excludesOffers: true,
};

describe("Quick View context — deal mode (R1)", () => {
  it("deal, bundle and product modes clear each other, and close clears the deal", () => {
    render(
      <QuickViewProvider>
        <Capture />
      </QuickViewProvider>,
    );
    act(() => api!.openBundleQuickView(bundle));
    act(() => api!.openDealQuickView(dealData));
    expect(api!.activeDeal).toEqual(dealData);
    expect(api!.activeBundle).toBeNull();
    expect(api!.activeSlug).toBeNull();

    act(() => api!.openBundleQuickView(bundle));
    expect(api!.activeDeal).toBeNull();

    act(() => api!.openDealQuickView(dealData));
    act(() => api!.openQuickView("a-product"));
    expect(api!.activeDeal).toBeNull();
    expect(api!.activeSlug).toBe("a-product");

    act(() => api!.openDealQuickView(dealData));
    act(() => api!.closeQuickView());
    expect(api!.activeDeal).toBeNull();
    expect(api!.isOpen).toBe(false);
  });
});

describe("QuickViewDrawer — deal mode (R2, R3)", () => {
  function renderDrawer() {
    render(
      <QuickViewProvider>
        <Capture />
        <QuickViewDrawer />
      </QuickViewProvider>,
    );
  }

  it("shows the full deal, makes no fetch and closes on Escape", () => {
    renderDrawer();
    act(() => api!.openDealQuickView(dealData));
    const dialog = screen.getByRole("dialog", { name: "Quick View" });
    expect(within(dialog).getByRole("heading", { level: 3 }).textContent).toBe("Fresh Meat Sale");
    const summary = within(dialog).getByText(dealData.subtitle!);
    expect(summary.className).not.toContain("line-clamp");
    expect(within(dialog).getByText("Ends Sat 26 Dec, 11:59 pm")).toBeTruthy();
    expect(within(dialog).getByText("Add £4.00 more to use this deal")).toBeTruthy();
    expect(within(dialog).getByText(EXCLUDES_OFFERS_NOTE)).toBeTruthy();
    expect(dialog.querySelector('[data-urgency="within-week"]')).not.toBeNull();
    const button = within(dialog).getByRole("link", { name: /Shop Deal/ });
    expect(button.getAttribute("href")).toBe("/categories/halal-meat");
    expect(button.className).toBe(DEAL_BUTTON_CLASSES);
    // No picture: the medallion fills the same 4:3 box.
    expect(dialog.querySelector(".aspect-4\\/3")).not.toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("leaves out what a deal does not have, and fits a picture", () => {
    renderDrawer();
    act(() =>
      api!.openDealQuickView({
        ...dealData,
        imageUrl: "https://cdn.example/p.webp",
        endsLabel: "",
        addMoreLabel: null,
        excludesOffers: false,
        urgency: null,
        badgeText: null,
      }),
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).not.toContain("Ends ");
    expect(dialog.textContent).not.toContain("more to use this deal");
    expect(dialog.textContent).not.toContain(EXCLUDES_OFFERS_NOTE);
    expect(dialog.querySelector("img")?.className).toContain("object-contain");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("DealCard (R4, R6)", () => {
  function renderCard(card: DealCardData = deal()) {
    return render(
      <QuickViewProvider>
        <Capture />
        <DealCard deal={card} />
      </QuickViewProvider>,
    );
  }

  it("is the product card shell with a fitted 4:3 picture and essentials only", () => {
    const { container } = renderCard();
    const wrap = container.querySelector("[data-deal-card]")!;
    expect(wrap.className).toContain("skew-card-wrap");
    expect(wrap.querySelector(".skew-card")).not.toBeNull();
    const box = wrap.querySelector(".aspect-4\\/3")!;
    expect(box.querySelector("img")?.className).toContain("object-contain");
    expect(box.querySelector("img")?.className).not.toContain("object-cover");
    expect(wrap.querySelector("h3")?.className).toContain("line-clamp-2");
    expect(within(wrap as HTMLElement).getByText(deal().subtitle!).className).toContain(
      "line-clamp-2",
    );
    expect(wrap.textContent).toContain("Ends Sat 26 Dec, 11:59 pm");
    // Moved to Quick View.
    expect(wrap.textContent).not.toContain(EXCLUDES_OFFERS_NOTE);
    expect(wrap.textContent).not.toContain("more to use this deal");
    const button = within(wrap as HTMLElement).getByRole("link", { name: /Shop Deal/ });
    expect(button.className).toBe(DEAL_BUTTON_CLASSES);
  });

  it("shows the medallion in the same box when there is no picture", () => {
    const { container } = renderCard(deal({ imageUrl: null }));
    const box = container.querySelector("[data-deal-card] .aspect-4\\/3")!;
    expect(box.querySelector("img")).toBeNull();
    expect(box.querySelector("svg")).not.toBeNull();
  });

  it("opens the deal in Quick View from the eye button, the Quick View button and the title", () => {
    renderCard();
    fireEvent.click(screen.getByRole("button", { name: "Quick view Fresh Meat Sale" }));
    expect(api!.activeDeal?.id).toBe("deal-1");
    act(() => api!.closeQuickView());

    fireEvent.click(screen.getByRole("button", { name: "Quick View" }));
    expect(api!.activeDeal?.id).toBe("deal-1");
    act(() => api!.closeQuickView());

    const title = screen.getByRole("link", { name: "Fresh Meat Sale" });
    expect(title.getAttribute("href")).toBe("/categories/halal-meat");
    const ctrl = new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true });
    act(() => {
      title.dispatchEvent(ctrl);
    });
    expect(api!.activeDeal).toBeNull();
    const plain = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    act(() => {
      title.dispatchEvent(plain);
    });
    expect(plain.defaultPrevented).toBe(true);
    expect(api!.activeDeal?.id).toBe("deal-1");
  });
});

describe("PromotionWidget — Ending Soon panel (R7)", () => {
  it("opens the shown deal in Quick View, and Escape in the drawer leaves the panel open", async () => {
    fetchSpy.mockImplementation(async () => ({
      ok: true,
      json: async () => ({ promotions: [deal()] }),
    }));
    render(
      <QuickViewProvider>
        <Capture />
        <PromotionWidget />
        <QuickViewDrawer />
      </QuickViewProvider>,
    );
    // The panel opens by itself on "/" once per session (#1872).
    const panelHeading = await waitFor(() =>
      screen.getByRole("button", { name: "Fresh Meat Sale" }),
    );
    const panel = document.querySelector('[role="dialog"][aria-modal="false"]')!;
    expect(panel).not.toBeNull();
    expect(within(panel as HTMLElement).getByRole("link", { name: /Shop Deal/ }).className).toBe(
      DEAL_BUTTON_CLASSES,
    );

    fireEvent.click(panelHeading);
    expect(api!.activeDeal?.id).toBe("deal-1");
    expect(screen.getByRole("dialog", { name: "Quick View" })).toBeTruthy();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Quick View" })).toBeNull();
    expect(document.querySelector('[role="dialog"][aria-modal="false"]')).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Quick view Fresh Meat Sale" }));
    expect(api!.activeDeal?.id).toBe("deal-1");
  });
});
