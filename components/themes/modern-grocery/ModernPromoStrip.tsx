import Link from "next/link";
import { ImageWithFallback } from "@/components/ui/ImageWithFallback";
import { Icon } from "@/components/icons/Icon";
import { composePublicUrl } from "@/lib/storage";
import { promotionBundleTotalPence, promotionHref, promotionLabel } from "@/lib/promotion-cta";
import { formatPrice } from "@/components/product/format-price";
import type { PromotionRow } from "@/lib/repositories/promotions";

/**
 * #1925 — a strip of the visitor's live promotions, shared by `modern-grocery` and `restaurant`
 * (which pass their own heading). Renders nothing when there are none, so no vendor ever sees an
 * empty placeholder. Each card links to its own promotion; there is no "view all" link because
 * no single page lists every kind of promotion.
 */
export function ModernPromoStrip({
  promotions,
  cdnBaseUrl,
  heading,
}: {
  promotions: readonly PromotionRow[];
  cdnBaseUrl: string | null;
  heading: string;
}) {
  if (promotions.length === 0) return null;

  return (
    <section className="space-y-3" aria-label={heading} data-theme-section="promo-strip">
      <div className="flex items-center gap-2">
        <Icon name="sparkles" size="sm" tone="accent" />
        <h2 className="text-xl font-bold text-primary">{heading}</h2>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {promotions.slice(0, 6).map((promo) => {
          const href = promotionHref(promo);
          const imageUrl =
            promo.imageKey && cdnBaseUrl ? composePublicUrl(cdnBaseUrl, promo.imageKey) : null;
          const totalPence = promotionBundleTotalPence(promo);
          const label = promotionLabel(promo);

          return (
            <Link
              key={promo.id}
              href={href}
              prefetch={false}
              className="group flex overflow-hidden rounded-2xl border border-black/10 bg-white transition-colors hover:border-action/50"
            >
              <div className="relative h-28 w-28 shrink-0 bg-surface-muted">
                {imageUrl ? (
                  <ImageWithFallback
                    src={imageUrl}
                    alt={promo.altText ?? promo.headline}
                    className="h-full w-full object-cover"
                    fallback={
                      <div className="flex h-full w-full items-center justify-center bg-accent-tint text-accent">
                        <Icon name="tag" size="lg" />
                      </div>
                    }
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-accent-tint text-accent">
                    <Icon name="tag" size="lg" />
                  </div>
                )}
              </div>

              <div className="flex min-w-0 flex-1 flex-col justify-between p-3.5">
                <div className="space-y-1">
                  {label && (
                    <span className="inline-block rounded-full bg-accent-tint px-2 py-0.5 text-[11px] font-semibold text-accent">
                      {label}
                    </span>
                  )}
                  <h3 className="line-clamp-2 text-sm font-bold text-primary group-hover:text-action">
                    {promo.headline}
                  </h3>
                </div>
                {totalPence !== null && (
                  <p className="text-sm font-extrabold text-primary">{formatPrice(totalPence)}</p>
                )}
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
