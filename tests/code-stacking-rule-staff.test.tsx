// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

vi.mock("@/lib/db", () => ({ getPrisma: vi.fn(), getPrismaWs: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/staff",
}));
vi.mock("@/features/admin/discount-codes", () => ({
  createDiscountCode: vi.fn(),
  deactivateDiscountCode: vi.fn(),
}));
vi.mock("@/features/admin/promotions", () => ({
  savePromotion: vi.fn(),
  requestPromotionBannerUpload: vi.fn(),
  deletePromotionAction: vi.fn(),
}));

const { DiscountCodesPanel } = await import("@/components/staff/DiscountCodesPanel");
const { PromotionForm } = await import("@/components/staff/PromotionForm");

/** #1894 R10, R11 — staff see the #1889 rule where they create and attach a code. */
afterEach(cleanup);

describe("code stacking rule on staff screens (#1894)", () => {
  it("R10: the Discount Codes panel states the rule under New code", () => {
    const { container } = render(<DiscountCodesPanel codes={[]} />);
    expect(
      container
        .querySelector("[data-code-stacking-rule]")
        ?.textContent?.replace(/\s+/g, " ")
        .trim(),
    ).toBe(
      "Percentage and fixed-amount codes never apply to items already on offer: items with a was-price, multi-buy prices (which includes bundles) and items in another promotion with its own code. The minimum order counts only the items a code applies to. Free-delivery codes are not affected.",
    );
  });

  it("R11: the promotion form shows the note under the discount-code picker", () => {
    const { container } = render(
      <PromotionForm
        promotion={{ discountCodeId: "dc-1" } as never}
        categories={[]}
        products={[]}
        bundles={[]}
        discountCodes={[
          { id: "dc-1", code: "ALL10", description: null, kind: "PERCENTAGE", value: 1000 },
        ]}
        timezone="Europe/London"
      />,
    );
    const picker = container.querySelector("#discountCodeId");
    const note = container.querySelector("[data-code-stacking-rule]");
    expect(picker).not.toBeNull();
    expect(note?.textContent).toBe("Excludes items already on offer and bundles.");
    expect(picker?.parentElement?.contains(note!)).toBe(true);
  });
});
