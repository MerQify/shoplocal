/**
 * #1872 — where a live promotion appears on the storefront. Pure: decided only by the promotion's
 * target columns, so no schema change and no staff setting.
 *
 * - The corner offers widget takes campaigns: no product and no bundle, and either store-wide (no
 *   department) or carrying a discount code. A department promotion with a code is a discount
 *   offer, so it goes to the widget too.
 * - The landing carousel keeps product, bundle and department offers.
 *
 * A promotion never appears in both.
 */
import type { PromotionRow } from "@/lib/repositories/promotions";

export type PromotionPlacement = "widget" | "carousel";

export type PlacementInput = Pick<
  PromotionRow,
  "productId" | "bundleId" | "categoryId" | "discountCodeId"
>;

export function promotionPlacement(p: PlacementInput): PromotionPlacement {
  return p.productId === null &&
    p.bundleId === null &&
    (p.categoryId === null || p.discountCodeId !== null)
    ? "widget"
    : "carousel";
}
