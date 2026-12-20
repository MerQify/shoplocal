import { getPrisma } from "@/lib/db";
import type { CustomerStatus } from "@/lib/promotion-eligibility";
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
  cartProductIds: string[],
  status: CustomerStatus,
): Promise<AutoAppliedPromotion | null> {
  return resolveAutoPromotionAtCheckout(getPrisma(), vendorId, cartProductIds, status);
}

export type { AutoAppliedPromotion };
