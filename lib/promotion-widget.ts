/**
 * #1872, #1896 — what `GET /api/promotions/widget` sends the Ending Soon panel for each deal. Pure, so the
 * shape, the "add £X more" rule, the end label and the "can it be had now" rule are unit-tested
 * apart from the route.
 */
import { formatPrice } from "@/components/product/format-price";
import { codeExcludesOffers } from "@/lib/discount-eligibility";
import { promotionFingerprint } from "@/lib/promotion-fingerprint";
import { promotionHref, promotionLabel } from "@/lib/promotion-cta";
import {
  URGENCY_BADGES,
  ukDateTime,
  urgencyTier,
  type UrgencyTier,
} from "@/lib/promotion-placement";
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
  /** #1889 R11 — the deal's code skips items already on offer, so the panel says so. */
  excludesOffers: boolean;
  /** #1896 R8 — the urgency badge's tier and its text. */
  urgency: UrgencyTier;
  urgencyLabel: string;
  endsLabel: string;
  fingerprint: string;
}

/**
 * "Add £X more to use this deal" while the basket's pre-discount subtotal is below the code's
 * minimum (the same figure `DiscountCode.minSubtotalPence` is checked against); otherwise null.
 */
export function addMoreLabel(
  minSubtotalPence: number | null | undefined,
  subtotalPence: number,
): string | null {
  if (minSubtotalPence == null || minSubtotalPence <= subtotalPence) return null;
  return `Add ${formatPrice(minSubtotalPence - subtotalPence)} more to use this deal`;
}

/**
 * "Ends Sun 22 Dec, 11:59 pm" in UK time. A deal states its real end instead of counting down: the
 * claim stays exact without adding pressure.
 */
export function endsLabel(endsAt: Date): string {
  return `Ends ${ukDateTime(endsAt)}`;
}

/**
 * Whether a deal's code can be redeemed at `now`. A deal that cannot be had must not be advertised,
 * so the panel drops it (R8). Checkout still decides redemption itself; this only governs display.
 */
export function isDealCodeUsable(row: Pick<PromotionRow, "discountCode">, now: Date): boolean {
  const code = row.discountCode;
  if (!code || !code.isActive) return false;
  const t = now.getTime();
  if (code.startsAt.getTime() > t) return false;
  if (code.endsAt !== null && code.endsAt.getTime() <= t) return false;
  return code.remainingRedemptions === null || code.remainingRedemptions > 0;
}

/** Only ever called for a row `rankWidgetPromotions` placed in Ending Soon, so `urgencyTier` is set. */
export function toWidgetPromotion(
  row: PromotionRow,
  cdnBaseUrl: string | null,
  subtotalPence: number,
  now: Date,
  /** #1889 R12 — the part of the basket this deal's code can apply to; defaults to all of it. */
  eligibleSubtotalPence: number = subtotalPence,
): WidgetPromotion {
  const urgency = urgencyTier(row, now) ?? "dont-miss";
  return {
    id: row.id,
    headline: row.headline,
    subtitle: row.subtitle,
    badgeText: row.badgeText,
    ctaLabel: promotionLabel(row),
    href: promotionHref(row),
    imageUrl: row.imageKey && cdnBaseUrl ? composePublicUrl(cdnBaseUrl, row.imageKey) : null,
    altText: row.altText,
    addMoreLabel: addMoreLabel(row.discountCode?.minSubtotalPence, eligibleSubtotalPence),
    excludesOffers: codeExcludesOffers(row.discountCode?.kind),
    urgency,
    urgencyLabel: URGENCY_BADGES[urgency].label,
    endsLabel: row.endsAt ? endsLabel(row.endsAt) : "",
    fingerprint: promotionFingerprint(row),
  };
}

/**
 * #1896 R24 — one card in the Shop page's "All deals": an Ending Soon deal past the store's limit
 * (a full `WidgetPromotion`, badge and all) or a carousel deal, which makes no time claim, so it has
 * no badge, no end line and no "add £X more".
 */
export type DealCard = Omit<WidgetPromotion, "urgency" | "urgencyLabel"> & {
  urgency: UrgencyTier | null;
  urgencyLabel: string | null;
};

export function toCarouselDealCard(row: PromotionRow, cdnBaseUrl: string | null): DealCard {
  return {
    id: row.id,
    headline: row.headline,
    subtitle: row.subtitle,
    badgeText: row.badgeText,
    ctaLabel: promotionLabel(row),
    href: promotionHref(row),
    imageUrl: row.imageKey && cdnBaseUrl ? composePublicUrl(cdnBaseUrl, row.imageKey) : null,
    altText: row.altText,
    addMoreLabel: null,
    excludesOffers: codeExcludesOffers(row.discountCode?.kind),
    urgency: null,
    urgencyLabel: null,
    endsLabel: "",
    fingerprint: promotionFingerprint(row),
  };
}
