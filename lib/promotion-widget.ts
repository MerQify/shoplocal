/**
 * #1872 — what `GET /api/promotions/widget` sends the offers widget for each promotion. Pure, so the
 * shape and the "add £X more" rule are unit-tested apart from the route.
 */
import { formatPrice } from "@/components/product/format-price";
import { promotionFingerprint } from "@/lib/promotion-fingerprint";
import { promotionHref, promotionLabel } from "@/lib/promotion-cta";
import type { PromotionRow } from "@/lib/repositories/promotions";
import { composePublicUrl } from "@/lib/storage";

export interface WidgetPromotion {
  id: string;
  headline: string;
  subtitle: string | null;
  badgeText: string | null;
  ctaLabel: string;
  href: string;
  imageUrl: string | null;
  altText: string | null;
  addMoreLabel: string | null;
  fingerprint: string;
}

/**
 * "Add £X more to use this offer" while the basket's pre-discount subtotal is below the code's
 * minimum (the same figure `DiscountCode.minSubtotalPence` is checked against); otherwise null.
 */
export function addMoreLabel(
  minSubtotalPence: number | null | undefined,
  subtotalPence: number,
): string | null {
  if (minSubtotalPence == null || minSubtotalPence <= subtotalPence) return null;
  return `Add ${formatPrice(minSubtotalPence - subtotalPence)} more to use this offer`;
}

export function toWidgetPromotion(
  row: PromotionRow,
  cdnBaseUrl: string | null,
  subtotalPence: number,
): WidgetPromotion {
  return {
    id: row.id,
    headline: row.headline,
    subtitle: row.subtitle,
    badgeText: row.badgeText,
    ctaLabel: promotionLabel(row),
    href: promotionHref(row),
    imageUrl: row.imageKey && cdnBaseUrl ? composePublicUrl(cdnBaseUrl, row.imageKey) : null,
    altText: row.altText,
    addMoreLabel: addMoreLabel(row.discountCode?.minSubtotalPence, subtotalPence),
    fingerprint: promotionFingerprint(row),
  };
}
