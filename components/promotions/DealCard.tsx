import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { ImageWithFallback } from "@/components/ui/ImageWithFallback";
import { UrgencyBadge } from "@/components/promotions/UrgencyBadge";
import { EXCLUDES_OFFERS_NOTE } from "@/lib/discount-eligibility";
import type { DealCard as DealCardData } from "@/lib/promotion-widget";

/**
 * #1896 R14/R25 — one deal on the Shop page, in the Ending Soon row or in "All deals". An Ending Soon
 * deal carries its urgency badge and exact end; a carousel deal makes no time claim, so it has
 * neither. Never shows a code: the deal's link takes the shopper to it.
 */
export function DealCard({ deal }: { deal: DealCardData }) {
  return (
    <article
      data-deal-card
      className="flex h-full flex-col overflow-hidden rounded-2xl border border-black/10 bg-white shadow-sm"
    >
      {deal.imageUrl && (
        <div className="flex h-32 shrink-0 items-center justify-center overflow-hidden bg-surface-muted">
          <ImageWithFallback
            src={deal.imageUrl}
            alt={deal.altText ?? ""}
            className="h-full w-full object-contain"
            fallback={null}
          />
        </div>
      )}
      <div className="flex flex-1 flex-col gap-2 p-4">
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
        <h3 className="text-base font-extrabold leading-tight text-primary">{deal.headline}</h3>
        {deal.subtitle && <p className="text-sm text-primary-muted">{deal.subtitle}</p>}
        {deal.endsLabel && (
          <p className="flex items-center gap-1.5 text-sm font-semibold text-primary">
            <Icon name="clock" className="h-4 w-4" />
            {deal.endsLabel}
          </p>
        )}
        {deal.addMoreLabel && (
          <p className="text-sm font-semibold text-action">{deal.addMoreLabel}</p>
        )}
        {deal.excludesOffers && (
          <p className="text-xs text-primary-muted">{EXCLUDES_OFFERS_NOTE}</p>
        )}
        <div className="mt-auto pt-1">
          <Link
            href={deal.href}
            className="inline-flex min-h-tap items-center gap-1 rounded-xl bg-action px-4 py-2 text-sm font-bold text-white hover:bg-action-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 lg:min-h-0"
          >
            {deal.ctaLabel}
            <Icon name="arrow-right" className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </article>
  );
}
