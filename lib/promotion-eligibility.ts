/**
 * #1872 / #1876 — who may see or be auto-applied a promotion, and the widget's ranking. Pure, so the
 * carousel, the Ending Soon panel and checkout auto-apply share one rule and it is unit-tested.
 *
 * Customer type is computed, never stored (`lib/repositories/customer-status.ts`). A visitor whose
 * type cannot be established — a guest, or any failure to read it — is UNKNOWN, never "new"
 * (owner clarification, 19 Dec 2026). An unknown visitor qualifies only for "All customers".
 */
import { promotionPlacement, type PlacementInput } from "@/lib/promotion-placement";
import type { PromotionRow } from "@/lib/repositories/promotions";

export type CustomerStatus =
  { known: false } | { known: true; hasCompletedOrder: boolean; loyaltyMember: boolean };

export const UNKNOWN_CUSTOMER: CustomerStatus = { known: false };

export type EligibilityInput = Pick<PromotionRow, "channel" | "audienceSegment">;

/** Website channel plus a customer type this visitor is positively established as. */
export function isPromotionEligible(p: EligibilityInput, status: CustomerStatus): boolean {
  if (p.channel !== "WEBSITE") return false;
  switch (p.audienceSegment) {
    case "ALL":
      return true;
    case "NEW_CUSTOMER":
      return status.known && !status.hasCompletedOrder;
    case "RETURNING_CUSTOMER":
      return status.known && status.hasCompletedOrder;
    case "LOYALTY_MEMBER":
      return status.known && status.loyaltyMember;
    default:
      return false;
  }
}

/**
 * The carousel's rows: placed in the carousel and eligible for this visitor, in input order. `now`
 * is the request time, so a deal leaves the carousel the moment its last 14 days begin (#1896) even
 * when the rows came from the landing cache.
 */
export function selectCarouselPromotions<T extends PlacementInput & EligibilityInput>(
  rows: readonly T[],
  status: CustomerStatus,
  now: Date,
): T[] {
  return rows.filter(
    (row) => promotionPlacement(row, now) === "carousel" && isPromotionEligible(row, status),
  );
}

type RankInput = PlacementInput & EligibilityInput & Pick<PromotionRow, "priority" | "createdAt">;

/**
 * #1896 R7 — the Ending Soon stack: widget-placed and eligible rows, soonest end first, then staff
 * priority, then newest. At most `limit` (the store's "Most Ending Soon deals shown").
 */
export function rankWidgetPromotions<T extends RankInput>(
  rows: readonly T[],
  status: CustomerStatus,
  now: Date,
  limit: number,
): T[] {
  const end = (p: T) => p.endsAt?.getTime() ?? Number.POSITIVE_INFINITY;
  return rows
    .filter((p) => promotionPlacement(p, now) === "widget" && isPromotionEligible(p, status))
    .sort(
      (a, b) =>
        end(a) - end(b) || b.priority - a.priority || b.createdAt.getTime() - a.createdAt.getTime(),
    )
    .slice(0, limit);
}
