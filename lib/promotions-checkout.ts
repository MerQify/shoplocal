import type { getPrisma } from "@/lib/db";
import { isPromotionEligible, type CustomerStatus } from "@/lib/promotion-eligibility";
import { loadCodeEligibility, type CartItemForDiscount } from "@/lib/repositories/discounts";
import { listLivePromotions } from "@/lib/repositories/promotions";

/**
 * Auto-applied promotion resolution at checkout (R9, R10, R11).
 * Pure business logic mapping cart contents to highest-priority eligible promotion.
 */

export interface AutoAppliedPromotion {
  promotionId: string;
  headline: string;
  discountCode: string;
}

/**
 * Resolves any active promotion that should be auto-applied at checkout.
 * Evaluates live promotions ordered by priority descending.
 * Matches:
 * 1. Store-wide promotions (categoryId === null && productId === null).
 * 2. Product-specific promotions (productId in cart).
 * 3. Department-scoped promotions (categoryId matches any cart line product's category or parent category).
 *
 * #1876 / #1872 — only Website Storefront promotions the customer qualifies for are considered:
 * the same rule as the carousel and the Flash Deals panel (`lib/promotion-eligibility.ts`). An unknown
 * visitor (a guest, or status unreadable) qualifies for "All customers" promotions only. A code the
 * shopper types in is not affected: that path never calls this function.
 */
export async function resolveAutoPromotionAtCheckout(
  prisma: ReturnType<typeof getPrisma>,
  vendorId: string,
  cartLines: readonly CartItemForDiscount[],
  status: CustomerStatus,
  now = new Date(),
): Promise<AutoAppliedPromotion | null> {
  if (cartLines.length === 0) return null;
  const cartProductIds = cartLines.map((l) => l.productId);

  // 1. Get live promotions for this vendor
  const livePromos = await listLivePromotions(prisma, vendorId, now, 10, "WEBSITE");
  const eligibleWithCodes = livePromos.filter(
    (p) => p.discountCode && p.discountCode.code.trim() !== "" && isPromotionEligible(p, status),
  );
  if (eligibleWithCodes.length === 0) return null;

  // 2. Fetch category mappings for cart products to test category matches
  const products = await prisma.product.findMany({
    where: { id: { in: cartProductIds }, vendorId },
    select: {
      id: true,
      categoryId: true,
      category: { select: { id: true, parentId: true } },
    },
  });

  const cartCategoryIds = new Set<string>();
  for (const p of products) {
    cartCategoryIds.add(p.categoryId);
    if (p.category?.parentId) cartCategoryIds.add(p.category.parentId);
  }
  const cartProductIdSet = new Set(cartProductIds);

  // #1889 R10 — a candidate whose code would be refused for this basket (every in-scope line is
  // already on offer, multi-buy priced or another coded promotion's) is skipped, so checkout never
  // pre-fills a code that then fails. FREE_DELIVERY codes take nothing off goods and are not checked.
  const codeAppliesToBasket = async (promo: (typeof eligibleWithCodes)[number]) => {
    const code = promo.discountCode;
    if (!code || code.kind === "FREE_DELIVERY") return true;
    const eligibility = await loadCodeEligibility(prisma, vendorId, {
      codeId: code.id,
      ownPromotions: livePromos.filter((p) => p.discountCode?.id === code.id),
      cartItems: cartLines,
      now,
    });
    return eligibility.eligibleSubtotalPence > 0;
  };
  const asApplied = (promo: (typeof eligibleWithCodes)[number]): AutoAppliedPromotion => ({
    promotionId: promo.id,
    headline: promo.headline,
    discountCode: promo.discountCode!.code,
  });

  // 3. Find first matching promotion by priority
  for (const promo of eligibleWithCodes) {
    if (!promo.discountCode) continue;

    // A. Product-specific
    if (promo.productId) {
      if (!cartProductIdSet.has(promo.productId)) continue;
    } else if (promo.categoryId) {
      // B. Department-scoped
      if (!cartCategoryIds.has(promo.categoryId)) continue;
    }
    // C. Store-wide (no categoryId and no productId) matches any basket.

    if (await codeAppliesToBasket(promo)) return asApplied(promo);
  }

  return null;
}
