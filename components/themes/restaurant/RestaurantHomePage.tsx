import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { IconMedallion } from "@/components/icons/IconMedallion";
import { ImageWithFallback } from "@/components/ui/ImageWithFallback";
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
import { ModernPromoStrip } from "@/components/themes/modern-grocery/ModernPromoStrip";
import { dietaryBadgeLabels, deliveryLine } from "@/components/themes/copy";

/**
 * `restaurant` homepage (#1925) — menu-first: a compact ordering hero, the vendor's dietary
 * badges, a meal-deal strip, the vendor's categories as large menu-section cards, a service strip
 * and customer feedback.
 *
 * A layout only: it runs on today's commerce (no item options, ASAP ordering or pause switch —
 * #1925's follow-ons). Reads `showPromoStrip`, `showDietaryBadges` and `showTrustStrip`, exactly
 * the manifest's `settings`. Every claim comes from the vendor's profile or delivery rules and
 * hides when unset (#239). Returns a fragment; the caller owns the `PageContainer`.
 */
export async function RestaurantHomePage({
  profile,
  livePromotions,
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

  const badges = profile && profile.showDietaryBadges ? dietaryBadgeLabels(profile) : [];
  const delivery = deliveryLine(profile);

  return (
    <>
      <section className="rounded-2xl border border-black/10 bg-primary px-6 py-7 text-white shadow-sm md:px-10">
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="max-w-2xl space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              {delivery && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-black/25 px-3 py-1">
                  <IconMedallion icon3d="delivery-van" size={18} className="-my-0.5" decorative />
                  <span>{delivery}</span>
                </span>
              )}
              {freeDeliveryThresholdPence !== null && (
                <span className="rounded-full bg-action px-3 py-1 text-white">
                  Free delivery over {formatPrice(freeDeliveryThresholdPence)}
                </span>
              )}
              {minimumOrderPence > 0 && (
                <span className="rounded-full bg-black/25 px-3 py-1 text-white/90">
                  {formatPrice(minimumOrderPence)} minimum delivery order
                </span>
              )}
            </div>

            {/* The page's h1 keeps a fallback (an empty h1 is an accessibility defect); the
                vendor's name is neutral and always true. */}
            <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-white md:text-4xl">
              {profile?.tagline ?? profile?.name ?? "Welcome"}
            </h1>

            {profile?.heroSubtitle && (
              <p className="max-w-xl text-sm leading-relaxed text-white/85">
                {profile.heroSubtitle}
              </p>
            )}

            {badges.length > 0 && (
              <ul className="flex flex-wrap gap-2 pt-1" aria-label="Dietary labels">
                {badges.map((label) => (
                  <li
                    key={label}
                    className="rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-semibold text-white"
                  >
                    {label}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap gap-3">
            <Link
              href="/categories"
              prefetch={false}
              className="inline-flex min-h-tap items-center gap-2 rounded-xl bg-action px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-action-hover"
            >
              View full menu
              <Icon name="arrow-right" size="sm" />
            </Link>
          </div>
        </div>
      </section>

      {profile?.showPromoStrip !== false && (
        <ModernPromoStrip
          promotions={livePromotions}
          cdnBaseUrl={cdnBaseUrl}
          heading="Meal deals"
        />
      )}

      {categories.length > 0 && (
        <section className="space-y-4" data-theme-section="menu-cards">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-bold text-primary">Explore the menu</h2>
            <Link
              href="/categories"
              prefetch={false}
              className="inline-flex min-h-tap items-center text-xs font-semibold text-action hover:underline lg:min-h-0"
            >
              All sections ({categories.length}) &rarr;
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {categories.map((category) => (
              <Link
                key={category.id}
                href={`/categories/${category.slug}`}
                prefetch={false}
                className="group flex items-center gap-4 rounded-2xl border border-black/10 bg-white p-3.5 transition-colors hover:border-action/50 hover:bg-surface-muted/40"
              >
                <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-action-tint">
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
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-base font-bold text-primary group-hover:text-action">
                    {category.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-primary-muted">Browse this section &rarr;</p>
                </div>
                <Icon
                  name="chevron-right"
                  size="sm"
                  className="shrink-0 text-primary-muted group-hover:text-action"
                />
              </Link>
            ))}
          </div>
        </section>
      )}

      {profile?.showTrustStrip !== false && (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="flex items-center gap-3.5 rounded-2xl border border-black/10 bg-white p-4">
            <IconMedallion icon3d="delivery-van" size={44} tint="action" decorative />
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wide text-primary">
                {profile?.offerCollection ? "Delivery & Collection" : "Local Delivery"}
              </h3>
              {delivery && <p className="text-xs text-primary-muted">{delivery}</p>}
            </div>
          </div>
          <div className="flex items-center gap-3.5 rounded-2xl border border-black/10 bg-white p-4">
            <IconMedallion icon3d="secure-checkout" size={44} tint="accent" decorative />
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wide text-primary">
                Secure Checkout
              </h3>
              <p className="text-xs text-primary-muted">Card payments by Stripe</p>
            </div>
          </div>
          <div className="flex items-center gap-3.5 rounded-2xl border border-black/10 bg-white p-4">
            <IconMedallion icon3d="order-updates" size={44} tint="danger" decorative />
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
