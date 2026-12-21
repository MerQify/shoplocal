import { getPrisma } from "@/lib/db";
import { getEnv } from "@/lib/config";
import { getCartIdentity } from "@/lib/cart-identity";
import { getCartRepository } from "@/lib/cart-service";
import { resolveCustomerStatus } from "@/lib/customer-status-service";
import { rankWidgetPromotions } from "@/lib/promotion-eligibility";
import { isDealCodeUsable, toWidgetPromotion, type WidgetPromotion } from "@/lib/promotion-widget";
import { codeExcludesOffers } from "@/lib/discount-eligibility";
import { loadCodeEligibility } from "@/lib/repositories/discounts";
import {
  listBasketCategoryIds,
  listLivePromotions,
  type PromotionRow,
} from "@/lib/repositories/promotions";
import { getCurrentVendorIdOrNull } from "@/lib/tenant";

/** How many live website promotions the widget ranks from before taking the top four. */
export const WIDGET_CANDIDATE_LIMIT = 50;

/**
 * Request-scoped read behind `GET /api/promotions/widget` (#1872): this visitor's ranked Flash Deals.
 * Reads only. Separate from the landing page's shared promotion cache, which holds nothing
 * per-visitor and stays shared.
 */
export async function getWidgetPromotionsForVisitor(
  userId: string | null,
  now = new Date(),
): Promise<WidgetPromotion[]> {
  const vendorId = await getCurrentVendorIdOrNull();
  if (!vendorId) return [];
  const prisma = getPrisma();
  const [rows, status, summary] = await Promise.all([
    listLivePromotions(prisma, vendorId, now, WIDGET_CANDIDATE_LIMIT, "WEBSITE"),
    resolveCustomerStatus(vendorId, userId),
    getCartIdentity().then((identity) => getCartRepository().getSummary(identity)),
  ]);
  const categoryIds = await listBasketCategoryIds(
    prisma,
    vendorId,
    summary.lines.map((l) => l.productId),
  );
  const { CDN_BASE_URL } = getEnv();
  // A deal whose code cannot be had right now is dropped before ranking (R8).
  const usable = rows.filter((row) => isDealCodeUsable(row, now));
  const ranked = rankWidgetPromotions(
    usable,
    status,
    { categoryIds, subtotalPence: summary.subtotalPence },
    now,
  );

  // #1889 R12 — "Add £X more" counts only the basket lines this deal's code can apply to: items
  // already on offer, multi-buy priced or in another coded promotion don't count, the same rule
  // checkout uses. An empty basket has nothing to split, so it costs no query.
  const cartItems = summary.lines.map((l) => ({
    productId: l.productId,
    quantity: l.quantity,
    lineTotalPence: l.lineTotalPence,
  }));
  const eligibleFor = async (row: PromotionRow): Promise<number> => {
    const code = row.discountCode;
    if (!code || !codeExcludesOffers(code.kind) || cartItems.length === 0) {
      return summary.subtotalPence;
    }
    const eligibility = await loadCodeEligibility(prisma, vendorId, {
      codeId: code.id,
      ownPromotions: rows.filter((r) => r.discountCode?.id === code.id),
      cartItems,
      now,
    });
    return eligibility.eligibleSubtotalPence;
  };
  const eligible = await Promise.all(ranked.map(eligibleFor));
  return ranked.map((row, i) =>
    toWidgetPromotion(row, CDN_BASE_URL ?? null, summary.subtotalPence, now, eligible[i]),
  );
}
