import { getPrisma } from "@/lib/db";
import { previewCheckoutCode } from "@/lib/checkout-preview-service";
import type { CustomerStatus } from "@/lib/promotion-eligibility";
import type { CartItemForDiscount } from "@/lib/repositories/discounts";
import {
  resolveAutoPromotionAtCheckout,
  type AutoAppliedPromotion,
} from "@/lib/promotions-checkout";

/**
 * Request-scoped checkout promotion resolution.
 * Takes no Prisma client from UI layers, keeping repository isolation clean.
 */
export async function getAutoPromotionForCheckout(
  vendorId: string,
  cartLines: readonly CartItemForDiscount[],
  status: CustomerStatus,
): Promise<AutoAppliedPromotion | null> {
  // #1891 — fill in a code only when the Apply button's own preview would accept it.
  return resolveAutoPromotionAtCheckout(getPrisma(), vendorId, cartLines, status, async (code) => {
    const preview = await previewCheckoutCode(code);
    return preview?.ok === true;
  });
}

export type { AutoAppliedPromotion };
