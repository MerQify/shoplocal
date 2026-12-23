// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PromotionHero } from "@/components/layout/PromotionHero";
import type { PromotionRow } from "@/lib/repositories/promotions";

/**
 * #1871 R5–R8, R10: a carousel slide's picture can be opened whole in one accessible dialog, and
 * the carousel does not rotate while it is open.
 *
 * jsdom does not implement `HTMLDialogElement.showModal`/`close`, so they are stubbed on the
 * prototype: the stubs flip `open` and fire `close` the way a browser does, and the assertions
 * check they were called rather than skipping the behaviour.
 */

const CDN = "https://cdn.example.test";

function promo(overrides: Partial<PromotionRow>): PromotionRow {
  return {
    id: "p",
    vendorId: "v",
    headline: "Headline",
    subtitle: null,
    badgeText: null,
    callToActionText: null,
    imageKey: null,
    altText: null,
    imageNeedsReview: false,
    linkUrl: null,
    priority: 0,
    isActive: true,
    startsAt: null,
    endsAt: null,
    audienceSegment: "ALL",
    channel: "WEBSITE",
    createdAt: new Date("2026-12-01T00:00:00Z"),
    updatedAt: new Date("2026-12-01T00:00:00Z"),
    categoryId: null,
    bundleId: null,
    discountCodeId: null,
    productId: null,
    ...overrides,
  } as PromotionRow;
}

const WITH_PICTURE = promo({
  id: "a",
  headline: "Get money back on every shop",
  subtitle: "100 points = £1 off.",
  imageKey: "vendors/v/promotions/a.webp",
  altText: "Rewards logo and a basket",
  linkUrl: "/account/loyalty",
  callToActionText: "See my rewards",
});
const WITHOUT_PICTURE = promo({ id: "b", headline: "Fresh Meat Sale" });

let showModal: ReturnType<typeof vi.fn>;
let close: ReturnType<typeof vi.fn>;

beforeEach(() => {
  showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  });
  close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  });
  HTMLDialogElement.prototype.showModal = showModal as unknown as () => void;
  HTMLDialogElement.prototype.close = close as unknown as () => void;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderHero() {
  return render(<PromotionHero promotions={[WITH_PICTURE, WITHOUT_PICTURE]} cdnBaseUrl={CDN} />);
}

function currentSlideLabel(container: HTMLElement): string | null {
  const slide = container.querySelector('[aria-roledescription="slide"][aria-hidden="false"]');
  return slide?.getAttribute("aria-label") ?? null;
}

describe("PromotionHero enlarge picture (#1871)", () => {
  it("R5: one enlarge link per slide with a picture, pointing at the picture", () => {
    renderHero();
    const links = screen.getAllByRole("link", { name: /^Enlarge picture:/, hidden: true });
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute("aria-label")).toBe(
      "Enlarge picture: Get money back on every shop",
    );
    expect(links[0].getAttribute("href")).toBe(`${CDN}/vendors/v/promotions/a.webp`);
    expect(
      screen.queryByRole("link", { name: "Enlarge picture: Fresh Meat Sale", hidden: true }),
    ).toBeNull();
  });

  it("R5: the control leaves the tab order when its slide is not current", () => {
    render(<PromotionHero promotions={[WITHOUT_PICTURE, WITH_PICTURE]} cdnBaseUrl={CDN} />);
    const link = screen.getByRole("link", { name: /^Enlarge picture:/, hidden: true });
    expect(link.tabIndex).toBe(-1);
  });

  it("R6: opens one modal dialog with the whole picture, copy and CTA", () => {
    const { container } = renderHero();
    expect(container.ownerDocument.querySelectorAll("dialog")).toHaveLength(1);

    const link = screen.getByRole("link", { name: /^Enlarge picture:/ });
    const notPrevented = fireEvent.click(link);
    expect(notPrevented).toBe(false);
    expect(showModal).toHaveBeenCalledTimes(1);

    const dialog = container.ownerDocument.querySelector("dialog")!;
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    const heading = container.ownerDocument.getElementById(dialog.getAttribute("aria-labelledby")!);
    expect(heading?.textContent).toBe("Get money back on every shop");

    const img = dialog.querySelector("img")!;
    expect(img.getAttribute("alt")).toBe("Rewards logo and a basket");
    expect(img.className).toContain("object-contain");
    expect(dialog.textContent).toContain("100 points = £1 off.");

    const cta = Array.from(dialog.querySelectorAll("a")).find((a) =>
      a.textContent?.includes("See my rewards"),
    );
    expect(cta?.getAttribute("href")).toBe("/account/loyalty");
    expect(dialog.querySelector('button[aria-label="Close picture"]')).not.toBeNull();
  });

  it("R6: alt text falls back to the headline", () => {
    render(<PromotionHero promotions={[{ ...WITH_PICTURE, altText: null }]} cdnBaseUrl={CDN} />);
    fireEvent.click(screen.getByRole("link", { name: /^Enlarge picture:/ }));
    const img = document.querySelector("dialog img")!;
    expect(img.getAttribute("alt")).toBe("Get money back on every shop");
  });

  it("R7: the close button closes it and focus returns to the opener", () => {
    renderHero();
    const link = screen.getByRole("link", { name: /^Enlarge picture:/ });
    fireEvent.click(link);
    fireEvent.click(document.querySelector('button[aria-label="Close picture"]')!);
    expect(close).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(link);
  });

  it("R7: a click on the backdrop (the dialog itself) closes it", () => {
    renderHero();
    fireEvent.click(screen.getByRole("link", { name: /^Enlarge picture:/ }));
    const dialog = document.querySelector("dialog")!;
    fireEvent.click(dialog.querySelector("h2")!);
    expect(close).not.toHaveBeenCalled();
    fireEvent.click(dialog);
    expect(close).toHaveBeenCalledTimes(1);
  });

  // Two promotions plus the #1896 "More Deals" card: three slides.
  it("R8: no rotation while open; rotation resumes after close once focus leaves", () => {
    vi.useFakeTimers();
    const { container } = renderHero();
    const link = screen.getByRole("link", { name: /^Enlarge picture:/ });
    expect(currentSlideLabel(container)).toBe("1 of 3");

    fireEvent.click(link);
    act(() => vi.advanceTimersByTime(6000));
    expect(currentSlideLabel(container)).toBe("1 of 3");

    fireEvent.click(document.querySelector('button[aria-label="Close picture"]')!);
    // Focus returns to the control inside the carousel, and focus inside a carousel pauses it
    // (WCAG 2.2.2, the existing rule). Rotation resumes once focus leaves.
    act(() => link.blur());
    act(() => vi.advanceTimersByTime(6000));
    expect(currentSlideLabel(container)).toBe("2 of 3");
  });

  it("R8: a carousel the shopper paused stays paused after close", () => {
    vi.useFakeTimers();
    const { container } = renderHero();
    fireEvent.click(screen.getByRole("button", { name: "Pause promotions rotation" }));
    const link = screen.getByRole("link", { name: /^Enlarge picture:/ });

    fireEvent.click(link);
    fireEvent.click(document.querySelector('button[aria-label="Close picture"]')!);
    act(() => link.blur());
    act(() => vi.advanceTimersByTime(6000));
    expect(currentSlideLabel(container)).toBe("1 of 3");
  });
});
