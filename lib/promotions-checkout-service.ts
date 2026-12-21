import { getPrisma } from "@/lib/db";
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
  return resolveAutoPromotionAtCheckout(getPrisma(), vendorId, cartLines, status);
}

export type { AutoAppliedPromotion };
