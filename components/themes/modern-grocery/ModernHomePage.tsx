import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { IconMedallion } from "@/components/icons/IconMedallion";
import { ImageWithFallback } from "@/components/ui/ImageWithFallback";
import { PromotionHero } from "@/components/layout/PromotionHero";
import { formatPrice } from "@/components/product/format-price";
import {
  CustomerFeedbackCards,
  ReviewLinkGroup,
} from "@/components/storefront/CustomerFeedbackCards";
import { getCategoryRepository } from "@/lib/categories-service";
import { getCustomerFeedbackRepository } from "@/lib/customer-feedback-service";
import { getVendorReviewLinkRepository } from "@/lib/vendor-review-links-service";
import type { ThemeHomePageProps } from "@/components/themes/home-data";
import { FEEDBACK_CARD_LIMIT } from "@/components/themes/classic-grocery/ClassicHomePage";
import { ModernPromoStrip } from "./ModernPromoStrip";
import { dietaryBadgeLabels, deliveryLine } from "@/components/themes/copy";

/**
 * `modern-grocery` homepage (#1925) — browse-first: a large hero, the vendor's dietary badges, a
 * deals strip, a shop-by-category grid, a service strip and customer feedback.
 *
 * Reads `heroStyle`, `showPromoStrip`, `showDietaryBadges` and `showTrustStrip` — exactly the
 * manifest's `settings`. Every claim comes from the vendor's profile or delivery rules and hides
 * when its field is unset (#239). Returns a fragment; the caller owns the `PageContainer`.
 */
export async function ModernHomePage({
  profile,
  livePromotions,
  newPromotionIds,
  cdnBaseUrl,
  freeDeliveryThresholdPence,
  minimumOrderPence,
}: ThemeHomePageProps) {
  const feedbackRepo = getCustomerFeedbackRepository();
  const [categories, approvedFeedback, feedbackSummary, reviewLinks] = await Promise.all([
    getCategoryRepository().listTopLevel(),
    feedbackRepo.listApproved(FEEDBACK_CARD_LIMIT),
    feedbackRepo.approvedSummary(),
    getVendorReviewLinkRepository().listActive(),
  ]);

  const heroStyle = profile?.heroStyle ?? "SPLIT_PROMO";
  const split = heroStyle === "SPLIT_PROMO" && livePromotions.length > 0;
  const compact = heroStyle === "COMPACT_BANNER";
  const badges = profile && profile.showDietaryBadges ? dietaryBadgeLabels(profile) : [];
  const delivery = deliveryLine(profile);

  return (
    <>
      <section
        data-theme-hero={heroStyle}
        className={`relative overflow-hidden rounded-3xl bg-primary text-white shadow-lg ${
          compact ? "px-6 py-6 md:px-10 md:py-8" : "px-6 py-10 md:px-12 md:py-14"
        }`}
      >
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-white/10 blur-3xl" />
        <div
          className={`relative z-10 gap-8 ${split ? "lg:grid lg:grid-cols-2 lg:items-stretch" : ""}`}
        >
          <div className="max-w-2xl space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {delivery && (
                <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/25 px-3 py-1 text-xs font-semibold text-white">
                  <IconMedallion icon3d="delivery-van" size={20} className="-my-0.5" decorative />
                  <span>{delivery}</span>
                </span>
              )}
              {freeDeliveryThresholdPence !== null && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-action px-3 py-1 text-xs font-semibold text-white">
                  Free delivery over {formatPrice(freeDeliveryThresholdPence)}
                </span>
              )}
              {minimumOrderPence > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-black/25 px-3 py-1 text-xs font-semibold text-white/90">
                  {formatPrice(minimumOrderPence)} minimum delivery order
                </span>
              )}
            </div>

            {/* The page's h1 keeps a fallback (an empty h1 is an accessibility defect); the
                vendor's name is neutral and always true. */}
            <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-white md:text-5xl">
              {profile?.tagline ?? profile?.name ?? "Welcome"}
            </h1>

            {profile?.heroSubtitle && (
              <p className="max-w-xl text-sm leading-relaxed text-white/85 md:text-base">
                {profile.heroSubtitle}
              </p>
            )}

            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                href="/categories"
                prefetch={false}
                className="inline-flex min-h-tap items-center gap-2 rounded-full bg-action px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-action-hover"
              >
                Shop all categories
                <Icon name="arrow-right" size="sm" />
              </Link>
            </div>

            {badges.length > 0 && (
              <ul className="flex flex-wrap gap-2" aria-label="Dietary labels">
                {badges.map((label) => (
                  <li
                    key={label}
                    className="inline-flex items-center rounded-full border border-white/25 bg-white/15 px-3.5 py-1.5 text-xs font-semibold text-white"
                  >
                    {label}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {split && (
            <div className="mt-8 lg:mt-0 lg:h-full">
              <PromotionHero
                promotions={livePromotions}
                cdnBaseUrl={cdnBaseUrl}
                newPromotionIds={newPromotionIds}
              />
            </div>
          )}
        </div>
      </section>

      {/* The split hero already carries the promotions, so the strip would repeat them. */}
      {profile?.showPromoStrip !== false && !split && (
        <ModernPromoStrip
          promotions={livePromotions}
          cdnBaseUrl={cdnBaseUrl}
          heading="Deals & offers"
        />
      )}

      {categories.length > 0 && (
        <section className="space-y-4" data-theme-section="category-grid">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-bold text-primary">Shop by category</h2>
            <Link
              href="/categories"
              prefetch={false}
              className="inline-flex min-h-tap items-center text-xs font-semibold text-action hover:underline lg:min-h-0"
            >
              Browse all ({categories.length}) &rarr;
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {categories.map((category) => (
              <Link
                key={category.id}
                href={`/categories/${category.slug}`}
                prefetch={false}
                className="group flex flex-col items-center gap-2.5 rounded-2xl border border-black/10 bg-white p-3.5 text-center transition-colors hover:border-action/50 hover:bg-surface-muted/40"
              >
                <div className="h-20 w-20 overflow-hidden rounded-full bg-action-tint">
                  <ImageWithFallback
                    src={category.imageUrl ?? `/images/categories/${category.slug}.jpg`}
                    alt=""
                    className="h-full w-full object-cover transition-transform group-hover:scale-105 motion-reduce:group-hover:scale-100"
                    fallback={
                      <div className="flex h-full w-full items-center justify-center text-primary">
                        <Icon name="tag" size="lg" />
                      </div>
                    }
                  />
                </div>
                <span className="line-clamp-2 text-xs font-bold text-primary group-hover:text-action">
                  {category.name}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {profile?.showTrustStrip !== false && (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="flex items-center gap-3.5 rounded-2xl border border-black/10 bg-white p-4">
            <IconMedallion icon3d="delivery-van" size={48} tint="action" decorative />
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wide text-primary">
                {profile?.offerCollection ? "Delivery & Collection" : "Local Delivery"}
              </h3>
              {delivery && <p className="text-xs text-primary-muted">{delivery}</p>}
            </div>
          </div>
          <div className="flex items-center gap-3.5 rounded-2xl border border-black/10 bg-white p-4">
            <IconMedallion icon3d="secure-checkout" size={48} tint="accent" decorative />
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wide text-primary">
                Secure Checkout
              </h3>
              <p className="text-xs text-primary-muted">Card payments by Stripe</p>
            </div>
          </div>
          <div className="flex items-center gap-3.5 rounded-2xl border border-black/10 bg-white p-4">
            <IconMedallion icon3d="order-updates" size={48} tint="danger" decorative />
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wide text-primary">
                Order Updates
              </h3>
              <p className="text-xs text-primary-muted">Status changes by email</p>
            </div>
          </div>
        </section>
      )}

      <CustomerFeedbackCards
        feedback={approvedFeedback}
        summary={feedbackSummary}
        reviewLinks={reviewLinks}
      />
      {approvedFeedback.length === 0 && <ReviewLinkGroup reviewLinks={reviewLinks} />}
    </>
  );
}
