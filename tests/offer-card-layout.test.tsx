// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { BundleCard } from "@/components/bundle/BundleCard";
import type { BundleItemInput } from "@/lib/bundle-pricing";
import { savingLabel } from "@/lib/price-psychology";

/**
 * `#1831` — the bundle card's "Buy this offer" was clipped at the phone card width, and cards in a
 * horizontal row were each their own content height.
 *
 * The layout itself (equal heights, nothing outside the card's box) is a browser measurement, in
 * `specs/2026-12-11-offer-card-layout/validation.md`. These cases pin the source of each fix, so a
 * later edit that puts `h-full` back on a wrapper or the button back beside the price fails here.
 *
 * Same `@/lib/db` mock as the other card tests: the cart action transitively imports
 * `@prisma/client/wasm`, which only Next's webpack build can resolve.
 */
vi.mock("@/lib/db", () => ({ getPrisma: vi.fn(), getPrismaWs: vi.fn() }));

afterEach(cleanup);

function item(overrides: Partial<BundleItemInput> = {}): BundleItemInput {
  return {
    productId: "p-1",
    slug: "medium-chicken",
    name: "Medium Chicken",
    unitLabel: "each",
    basePrice: 500,
    originalPrice: null,
    quantity: 4,
    isActive: true,
    stockQuantity: 50,
    tier: { groupQuantity: 4, groupPricePence: 1800, isActive: true },
    ...overrides,
  };
}

function renderCard(items: BundleItemInput[]) {
  return render(
    <ul>
      <BundleCard
        id="bundle-1"
        slug="four-medium-chickens"
        name="4 Medium Chickens"
        tagline="4 for £18 — 1100-1200g each"
        imageKey="bundles/chickens.webp"
        altText="Four chickens"
        items={items}
        cdnBaseUrl="https://cdn.example"
      />
    </ul>,
  );
}

const source = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");

describe("offer card layout (#1831)", () => {
  it("R1: neither card wrapper carries h-full, which turned off the row's stretch", () => {
    const { container } = renderCard([item()]);
    const li = container.querySelector("li.skew-card-wrap");
    expect(li).not.toBeNull();
    expect(li!.className.split(/\s+/)).not.toContain("h-full");

    const productCard = source("components/product/ProductCard.tsx");
    expect(productCard).toContain('<div className="skew-card-wrap">');
    expect(productCard).not.toMatch(/skew-card-wrap h-full/);
  });

  it("R3/R4: the button is full width, one line, tap-sized below lg, and below the price", () => {
    renderCard([item()]);
    const button = screen.getByRole("button", { name: "Buy this offer" });
    const classes = button.className.split(/\s+/);
    for (const cls of ["w-full", "whitespace-nowrap", "min-h-tap", "lg:min-h-0"]) {
      expect(classes).toContain(cls);
    }
    expect(button.getAttribute("data-tap-surface")).toBe("bundle-card");

    // Stacked: the footer is a column, and the price is not in the button's row.
    const footer = button.closest("form")!.parentElement!;
    expect(footer.className.split(/\s+/)).toContain("flex-col");
    expect(footer.className).not.toMatch(/justify-between/);
  });

  it("R6: a saving shows the product card's badge text on the image and 'Save £X' under the price", () => {
    renderCard([item()]);
    const badge = screen.getByText(savingLabel(2000, 1800)!);
    expect(badge.textContent).toBe("Save £2.00 (10%)");
    expect(badge.className).toContain("bg-danger");
    expect(screen.getByText("Save £2.00")).toBeTruthy();
  });

  it("R6: no saving, no badge, and the button adds everything", () => {
    renderCard([item({ tier: null, quantity: 2 })]);
    expect(screen.queryByText(/^Save /)).toBeNull();
    expect(screen.getByRole("button", { name: "Add all 2 to basket" })).toBeTruthy();
  });

  it("R7: the name and the tagline are clamped to two lines", () => {
    renderCard([item()]);
    expect(screen.getByRole("heading", { name: "4 Medium Chickens" }).className).toContain(
      "line-clamp-2",
    );
    expect(screen.getByText("4 for £18 — 1100-1200g each").className).toContain("line-clamp-2");
  });

  it("R8: the count is units, not distinct products", () => {
    renderCard([item()]);
    expect(screen.getByText("4 items")).toBeTruthy();
    cleanup();
    renderCard([item({ quantity: 1, tier: null })]);
    expect(screen.getByText("1 item")).toBeTruthy();
  });

  it("R9: the button still posts this bundle's id", () => {
    const { container } = renderCard([item()]);
    const hidden = container.querySelector('form input[type="hidden"][name="bundleId"]');
    expect(hidden?.getAttribute("value")).toBe("bundle-1");
  });
});
