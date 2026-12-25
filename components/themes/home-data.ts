import { timeStorefrontRender } from "@/lib/storefront-render-timing";
import { getEnv } from "@/lib/config";
import { getShopperDeliveryRules } from "@/lib/delivery-pricing-service";
import { getLivePromotionsForStorefront } from "@/lib/promotions-service";
import { getStorefrontSession } from "@/lib/storefront-session";
import { resolveCustomerStatus } from "@/lib/customer-status-service";
import { selectCarouselPromotions, UNKNOWN_CUSTOMER } from "@/lib/promotion-eligibility";
import { isNewPromotion } from "@/lib/promotion-placement";
import type { VendorProfile } from "@/lib/repositories/vendor";
import type { PromotionRow } from "@/lib/repositories/promotions";

/**
 * #1925 — the data every theme's `HomePage` receives. Loaded once by the caller (the landing page,
 * or the staff preview) so every theme renders from the same request-scoped facts. A theme that
 * needs more (categories, feedback) fetches it inside its own async component, as the classic
 * homepage always has.
 */
export interface ThemeHomePageProps {
  profile: VendorProfile | null;
  /** This visitor's carousel: live website promotions they qualify for, minus Ending Soon deals. */
  livePromotions: PromotionRow[];
  newPromotionIds: string[];
  cdnBaseUrl: string | null;
  /** Null when free delivery is not offered in this shopper's area (#890). */
  freeDeliveryThresholdPence: number | null;
  minimumOrderPence: number;
}

export async function loadThemeHomeProps(
  profileRequest: Promise<VendorProfile | null>,
): Promise<ThemeHomePageProps> {
  const [profile, cachedPromotions, deliveryRules, customerStatus] = await timeStorefrontRender(
    "hero.data",
    () =>
      Promise.all([
        profileRequest,
        timeStorefrontRender("hero.promotions", () => getLivePromotionsForStorefront()),
        profileRequest.then((profile) =>
          timeStorefrontRender("hero.delivery-rules", () =>
            getShopperDeliveryRules(profile, "DELIVERY"),
          ),
        ),
        // #1872 — memoised session read (the rewards launcher reads it too); a guest costs no query.
        Promise.all([profileRequest, getStorefrontSession()]).then(([profile, session]) =>
          profile ? resolveCustomerStatus(profile.id, session?.user?.id ?? null) : UNKNOWN_CUSTOMER,
        ),
      ]),
  );
  // #1872 — the shared cache holds every live website promotion; this visitor's carousel keeps the
  // ones they qualify for that are not Ending Soon deals (those go to the Ending Soon panel). Placement is
  // decided against the request time, so a deal leaves the carousel when its last 14 days begin.
  const now = new Date();
  const livePromotions = selectCarouselPromotions(cachedPromotions, customerStatus, now);
  const newPromotionIds = livePromotions.filter((p) => isNewPromotion(p, now)).map((p) => p.id);

  const { CDN_BASE_URL } = getEnv();
  // P7.5c+f (#239): the hero used to state "Free Delivery Over £30" to every
  // vendor. Aheed's threshold IS £30, so the literal was accidentally true for
  // the vendor it was written for and wrong for SriMart, whose threshold is
  // £50 — the string was hiding a data bug, not just a copy one. Both badges
  // now read the vendor's own config and disappear when the rule doesn't apply.
  // #890: resolved for this shopper's own delivery area (the `delivery-postcode` cookie), so a
  // district that charges differently never sees the store-wide claim. A threshold of 0 means free
  // delivery is not offered there, so it hides the badge exactly as null does.
  const freeDeliveryThresholdPence =
    deliveryRules.freeDeliveryThresholdPence && deliveryRules.freeDeliveryThresholdPence > 0
      ? deliveryRules.freeDeliveryThresholdPence
      : null;

  return {
    profile,
    livePromotions,
    newPromotionIds,
    cdnBaseUrl: CDN_BASE_URL ?? null,
    freeDeliveryThresholdPence,
    minimumOrderPence: deliveryRules.minimumOrderPence,
  };
}
