"use client";

import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/icons/Icon";
import { ImageWithFallback } from "@/components/ui/ImageWithFallback";
import { UrgencyBadge } from "@/components/promotions/UrgencyBadge";
import { NoDealImage } from "@/components/promotions/DealQuickViewContent";
import { useQuickView, type DealQuickViewData } from "@/components/product/quick-view-context";
import {
  QuickViewCardButtons,
  QuickViewTitleLink,
} from "@/components/product/QuickViewCardTriggers";
import { DEAL_BUTTON_CLASSES } from "@/lib/deal-button";
import type { DealCard as DealCardData } from "@/lib/promotion-widget";

/**
 * #1896 R14/R25 — one deal on the Shop page, in the Ending Soon row or in "All deals". An Ending Soon
 * deal carries its urgency badge and exact end; a carousel deal makes no time claim, so it has
 * neither. Never shows a code: the deal's link takes the shopper to it.
 *
 * #1904 — THE SAME CARD AS A PRODUCT OR A BUNDLE. It sits in `Card variant="product"` (the
 * `.skew-card` shell) with the product card's 4:3 picture box, always present so cards line up; the
 * picture is FITTED (`object-contain`), never cropped, because deal pictures often carry text (owner
 * decision). It opens in Quick View the same three ways (`QuickViewCardTriggers`): the hover button,
 * the mobile eye button and a plain click on the title. The card shows only the essentials (badges,
 * a two-line title and summary, the end date, the button); "Add £X more" and the terms note are in
 * Quick View. The button is the shared `DEAL_BUTTON_CLASSES` with the promotion's own wording.
 *
 * No `h-full` on the wrapper, as `BundleCard` (#1831): the row or grid stretches it.
 */
export function DealCard({ deal, as = "div" }: { deal: DealCardData; as?: "div" | "li" }) {
  const { openDealQuickView } = useQuickView();
  const quickView: DealQuickViewData = {
    id: deal.id,
    headline: deal.headline,
    subtitle: deal.subtitle,
    badgeText: deal.badgeText,
    urgency: deal.urgency,
    ctaLabel: deal.ctaLabel,
    href: deal.href,
    imageUrl: deal.imageUrl,
    altText: deal.altText,
    endsLabel: deal.endsLabel,
    addMoreLabel: deal.addMoreLabel,
    excludesOffers: deal.excludesOffers,
  };
  const open = () => openDealQuickView(quickView);
  const Wrapper = as;

  return (
    <Wrapper className="skew-card-wrap" data-deal-card="">
      <Card variant="product">
        <div className="relative aspect-4/3 w-full shrink-0 overflow-hidden bg-surface-muted">
          <div className="skew-card-inner h-full w-full">
            {deal.imageUrl ? (
              <ImageWithFallback
                src={deal.imageUrl}
                alt={deal.altText ?? ""}
                className="h-full w-full object-contain"
                fallback={<NoDealImage />}
              />
            ) : (
              <NoDealImage />
            )}
          </div>
          <QuickViewCardButtons name={deal.headline} onOpen={open} />
        </div>

        <div className="skew-card-inner flex flex-1 flex-col gap-2 p-3.5">
          {(deal.urgency || deal.badgeText) && (
            <div className="flex flex-wrap gap-1.5">
              {deal.urgency && <UrgencyBadge tier={deal.urgency} />}
              {deal.badgeText && (
                <span className="inline-block rounded-full bg-action px-2.5 py-1 text-xs font-bold text-white">
                  {deal.badgeText}
                </span>
              )}
            </div>
          )}
          <h3 className="line-clamp-2 text-sm leading-tight font-semibold text-black/90">
            <QuickViewTitleLink
              href={deal.href}
              onOpen={open}
              className="hover:text-action hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action rounded-xs"
            >
              {deal.headline}
            </QuickViewTitleLink>
          </h3>
          {deal.subtitle && <p className="line-clamp-2 text-xs text-black/60">{deal.subtitle}</p>}
          {deal.endsLabel && (
            <p className="flex items-center gap-1.5 text-xs font-semibold text-primary">
              <Icon name="clock" className="h-3.5 w-3.5" />
              {deal.endsLabel}
            </p>
          )}
          <div className="mt-auto border-t border-black/5 pt-2">
            <Link href={deal.href} prefetch={false} className={DEAL_BUTTON_CLASSES}>
              {deal.ctaLabel}
              <Icon name="arrow-right" className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </Card>
    </Wrapper>
  );
}
