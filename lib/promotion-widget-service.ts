import { getPrisma } from "@/lib/db";
import { getEnv } from "@/lib/config";
import { getCartIdentity } from "@/lib/cart-identity";
import { getCartRepository } from "@/lib/cart-service";
import { resolveCustomerStatus } from "@/lib/customer-status-service";
import { rankWidgetPromotions } from "@/lib/promotion-eligibility";
import { isDealCodeUsable, toWidgetPromotion, type WidgetPromotion } from "@/lib/promotion-widget";
import { listBasketCategoryIds, listLivePromotions } from "@/lib/repositories/promotions";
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
  return rankWidgetPromotions(
    usable,
    status,
    { categoryIds, subtotalPence: summary.subtotalPence },
    now,
  ).map((row) => toWidgetPromotion(row, CDN_BASE_URL ?? null, summary.subtotalPence, now));
}
