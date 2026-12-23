"use client";

import { Card } from "@/components/ui/Card";
import { ImageWithFallback } from "@/components/ui/ImageWithFallback";
import { Icon } from "@/components/icons/Icon";
import { IconMedallion } from "@/components/icons/IconMedallion";
import { UrgencyBadge } from "@/components/promotions/UrgencyBadge";
import { DEAL_BUTTON_CLASSES } from "@/lib/deal-button";
import type { FestiveBonusCard } from "@/lib/festive-bonus";
import Link from "next/link";

/**
 * #1910 R9 — the festive bonus, first in the Shop page's Ending Soon row. The same shell and 4:3
 * picture box as `DealCard`, with the rewards medallion in place of a picture. No Quick View and no
 * hide button (deal cards in the row have none either); "See rewards" opens `/account/loyalty` (#1915).
 * Every name and figure comes from the store's settings, via `festiveBonusCard`.
 */
export function FestiveBonusDealCard({
  bonus,
  as = "div",
  interactive = true,
}: {
  bonus: FestiveBonusCard;
  as?: "div" | "li";
  /** #1913 R9 — false on `/staff/loyalty`'s preview: See rewards is shown, not clickable. */
  interactive?: boolean;
}) {
  const Wrapper = as;
  const medallion = <IconMedallion icon3d="rewards-coin" size={64} decorative />;
  return (
    <Wrapper className="skew-card-wrap" data-festive-bonus-card="">
      <Card variant="product">
        <div className="relative aspect-4/3 w-full shrink-0 overflow-hidden bg-surface-muted">
          <div className="skew-card-inner flex h-full w-full items-center justify-center">
            {/* #1913 — the period's own picture, fitted, never cropped; the medallion without one. */}
            {bonus.imageUrl ? (
              <ImageWithFallback
                src={bonus.imageUrl}
                alt=""
                className="h-full w-full object-contain"
                fallback={medallion}
              />
            ) : (
              medallion
            )}
          </div>
        </div>

        <div className="skew-card-inner flex flex-1 flex-col gap-2 p-3.5">
          {bonus.urgency && (
            <div className="flex flex-wrap gap-1.5">
              <UrgencyBadge tier={bonus.urgency} />
            </div>
          )}
          <h3 className="text-sm leading-tight font-semibold text-black/90">{bonus.headline}</h3>
          <ul className="space-y-1 text-xs text-black/60">
            {bonus.tierLines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="flex items-center gap-1.5 text-xs font-semibold text-primary">
            <Icon name="clock" className="h-3.5 w-3.5" />
            {bonus.endsLabel}
          </p>
          <div className="mt-auto border-t border-black/5 pt-2">
            {interactive ? (
              // #1915 — the shopper's Loyalty & Rewards page (owner, 23 Dec).
              <Link href="/account/loyalty" prefetch={false} className={DEAL_BUTTON_CLASSES}>
                See rewards
                <Icon name="arrow-right" className="h-4 w-4" />
              </Link>
            ) : (
              <span className={DEAL_BUTTON_CLASSES} aria-hidden="true">
                See rewards
                <Icon name="arrow-right" className="h-4 w-4" />
              </span>
            )}
          </div>
        </div>
      </Card>
    </Wrapper>
  );
}
