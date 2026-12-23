import { getPrisma } from "@/lib/db";
import { getEnv } from "@/lib/config";
import { getCartIdentity } from "@/lib/cart-identity";
import { getCartRepository } from "@/lib/cart-service";
import { resolveCustomerStatus } from "@/lib/customer-status-service";
import { clampEndingSoonMaxDeals } from "@/lib/ending-soon-settings";
import { rankWidgetPromotions, selectCarouselPromotions } from "@/lib/promotion-eligibility";
import {
  isDealCodeUsable,
  toCarouselDealCard,
  toWidgetPromotion,
  type DealCard,
  type WidgetPromotion,
} from "@/lib/promotion-widget";
import { codeExcludesOffers } from "@/lib/discount-eligibility";
import { loadCodeEligibility } from "@/lib/repositories/discounts";
import {
  ENDING_SOON_CANDIDATE_LIMIT,
  listEndingSoonCandidates,
  listLivePromotions,
  type PromotionRow,
} from "@/lib/repositories/promotions";
import { getCurrentVendorIdOrNull } from "@/lib/tenant";
import { getLoyaltyConfig, getTiers } from "@/lib/repositories/loyalty";
import { listBonusPeriods } from "@/lib/repositories/loyalty-bonus";
import { festiveBonusCard, type FestiveBonusCard } from "@/lib/festive-bonus";
import { getCurrentVendorProfile } from "@/lib/vendor-service";

/** #1896 R24 — how many other live website promotions "All deals" reads. */
export const ALL_DEALS_LIMIT = 200;

export interface VisitorDeals {
  /** The Ending Soon panel's and Shop page row's deals: within the store's limit, soonest first. */
  endingSoon: WidgetPromotion[];
  /** #1896 R24 — everything else this visitor can use: Ending Soon deals past the limit, then the rest. */
  more: DealCard[];
  /** #1910 — the festive bonus card, shown first and on top of the limit, or null. */
  bonus: FestiveBonusCard | null;
}

const NO_DEALS: VisitorDeals = { endingSoon: [], more: [], bonus: null };

/**
 * #1910 R4 — the store's festive bonus card. Its own reads, so a failure here leaves the deals alone:
 * logged, and the card is simply not shown.
 */
async function readBonus(
  prisma: ReturnType<typeof getPrisma>,
  vendorId: string,
  now: Date,
  cdnBaseUrl: string | null,
): Promise<FestiveBonusCard | null> {
  try {
    // A store with loyalty off reads nothing more.
    const config = await getLoyaltyConfig(prisma, vendorId);
    if (!config.loyaltyEnabled) return null;
    const [tiers, periods] = await Promise.all([
      getTiers(prisma, vendorId),
      listBonusPeriods(prisma, vendorId),
    ]);
    return festiveBonusCard({
      loyaltyEnabled: true,
      pointsPerPoundEarned: config.pointsPerPoundEarned,
      tiers,
      periods,
      now,
      cdnBaseUrl,
    });
  } catch (error) {
    console.error("Festive bonus could not be read:", error);
    return null;
  }
}

/**
 * #1872, #1896 — one visitor's deals, shared by `GET /api/promotions/widget` (the panel) and the
 * Shop page (`/categories`), so the two can never disagree. Reads only. Separate from the landing
 * page's shared promotion cache, which holds nothing per-visitor and stays shared.
 *
 * `withMore` skips the "All deals" read for the panel, which never shows it.
 */
async function readVisitorDeals(
  userId: string | null,
  now: Date,
  withMore: boolean,
): Promise<VisitorDeals> {
  const vendorId = await getCurrentVendorIdOrNull();
  if (!vendorId) return NO_DEALS;
  const prisma = getPrisma();
  const [candidates, status, summary, profile, liveRows, bonus] = await Promise.all([
    listEndingSoonCandidates(prisma, vendorId, now),
    resolveCustomerStatus(vendorId, userId),
    getCartIdentity().then((identity) => getCartRepository().getSummary(identity)),
    getCurrentVendorProfile(),
    withMore
      ? listLivePromotions(prisma, vendorId, now, ALL_DEALS_LIMIT, "WEBSITE")
      : Promise.resolve([] as PromotionRow[]),
    readBonus(prisma, vendorId, now, getEnv().CDN_BASE_URL ?? null),
  ]);
  const { CDN_BASE_URL } = getEnv();
  const cdn = CDN_BASE_URL ?? null;
  const limit = clampEndingSoonMaxDeals(profile?.endingSoonMaxDeals);

  // A deal whose code cannot be had right now is dropped before ranking (#1872 R8).
  const usable = candidates.filter((row) => isDealCodeUsable(row, now));
  const ranked = rankWidgetPromotions(usable, status, now, ENDING_SOON_CANDIDATE_LIMIT);
  const shown = ranked.slice(0, limit);
  const overflow = withMore ? ranked.slice(limit) : [];

  // #1889 R12 — "Add £X more" counts only the basket lines this deal's code can apply to: items
  // already on offer, multi-buy priced or in another coded promotion don't count, the same rule
  // checkout uses. An empty basket has nothing to split, so it costs no query.
  const cartItems = summary.lines.map((l) => ({
    productId: l.productId,
    quantity: l.quantity,
    lineTotalPence: l.lineTotalPence,
  }));
  const eligibleFor = async (row: PromotionRow): Promise<number> => {
    const code = row.discountCode;
    if (!code || !codeExcludesOffers(code.kind) || cartItems.length === 0) {
      return summary.subtotalPence;
    }
    const eligibility = await loadCodeEligibility(prisma, vendorId, {
      codeId: code.id,
      ownPromotions: candidates.filter((r) => r.discountCode?.id === code.id),
      cartItems,
      now,
    });
    return eligibility.eligibleSubtotalPence;
  };
  const toWidget = async (rows: PromotionRow[]) => {
    const eligible = await Promise.all(rows.map(eligibleFor));
    return rows.map((row, i) =>
      toWidgetPromotion(row, cdn, summary.subtotalPence, now, eligible[i]),
    );
  };

  const endingSoon = await toWidget(shown);
  if (!withMore) return { endingSoon, more: [], bonus };

  // The rest: what the carousel would offer this visitor, minus anything already listed above (a
  // deal is in Ending Soon or the carousel, never both, so this filter is a guard, not a rule).
  const listed = new Set(ranked.map((row) => row.id));
  const others = selectCarouselPromotions(liveRows, status, now).filter(
    (row) => !listed.has(row.id),
  );
  const more: DealCard[] = [
    ...(await toWidget(overflow)),
    ...others.map((row) => toCarouselDealCard(row, cdn)),
  ];
  return { endingSoon, more, bonus };
}

/** The Ending Soon panel's deals and festive bonus for this visitor (`GET /api/promotions/widget`). */
export async function getWidgetPromotionsForVisitor(
  userId: string | null,
  now = new Date(),
): Promise<{ promotions: WidgetPromotion[]; bonus: FestiveBonusCard | null }> {
  const { endingSoon, bonus } = await readVisitorDeals(userId, now, false);
  return { promotions: endingSoon, bonus };
}

/** #1896 R24 — the Shop page's Ending Soon row and "All deals" section for this visitor. */
export async function getAllDealsForVisitor(
  userId: string | null,
  now = new Date(),
): Promise<VisitorDeals> {
  return readVisitorDeals(userId, now, true);
}
