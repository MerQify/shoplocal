"use client";

import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { IconMedallion } from "@/components/icons/IconMedallion";
import { ImageWithFallback } from "@/components/ui/ImageWithFallback";
import { UrgencyBadge } from "@/components/promotions/UrgencyBadge";
import { EXCLUDES_OFFERS_NOTE } from "@/lib/discount-eligibility";
import { DEAL_BUTTON_CLASSES } from "@/lib/deal-button";
import type { DealQuickViewData } from "@/components/product/quick-view-context";

/** A deal with no picture, or whose picture is missing: the same box either way. */
export function NoDealImage() {
  return (
    <div className="flex h-full w-full items-center justify-center bg-surface-muted">
      <IconMedallion icon="ticket-percent" size={40} decorative />
    </div>
  );
}

/**
 * #1904 R3 — a deal in the Quick View drawer, the body `QuickViewDrawer` renders in deal mode.
 * Everything comes from the card or panel that opened it, so nothing is fetched. This is where the
 * details the card leaves out live: the full summary, "Add £X more" and the terms note.
 */
export function DealQuickViewContent({ deal }: { deal: DealQuickViewData }) {
  return (
    <div className="flex flex-col gap-6">
      <div className="aspect-4/3 w-full overflow-hidden rounded-2xl bg-surface-muted">
        {deal.imageUrl ? (
          // Fitted, never cropped: deal pictures often carry text (owner decision, #1904).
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

      <div className="flex flex-col gap-2">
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
        <h3 className="text-xl sm:text-2xl font-bold text-primary">{deal.headline}</h3>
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
      </div>

      <Link href={deal.href} prefetch={false} className={DEAL_BUTTON_CLASSES}>
        {deal.ctaLabel}
        <Icon name="arrow-right" className="h-4 w-4" />
      </Link>
    </div>
  );
}
