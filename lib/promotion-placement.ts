/**
 * #1872 — where a live promotion appears on the storefront, and the labels that make a time claim.
 * Pure: decided only by the promotion row (and the request time), so no schema change and no staff
 * setting can switch the "Flash Deals" label on for a promotion that fails the test.
 *
 * The panel is titled "Flash Deals", which tells a shopper the saving is real and ends soon. A false
 * time-limit claim is banned outright by the DMCC Act 2024, Schedule 20 paragraph 7, and the CMA's
 * guidance (CMA207, "Using urgency and price reduction claims online") names deals that run past
 * their stated end. So the panel takes only what the data proves (owner decisions, 20 Dec 2026):
 *
 * - "flash": a discount code, fixed dates at most `FLASH_DEAL_MAX_HOURS` apart, and a code that
 *   starts no later and ends no later than the deal;
 * - "ending-soon": a longer deal that passes every other rule, during its final
 *   `FLASH_DEAL_MAX_HOURS`.
 *
 * Everything else goes to the carousel, which makes no time claim. A promotion never appears in
 * both. Rationale: `specs/2026-12-19-promotions-corner-widget/plan.md`, "Flash Deals".
 */
import type { PromotionRow } from "@/lib/repositories/promotions";

export const FLASH_DEAL_MAX_HOURS = 72;
export const NEW_DEAL_DAYS = 3;

const HOUR_MS = 60 * 60 * 1000;
const FLASH_DEAL_MAX_MS = FLASH_DEAL_MAX_HOURS * HOUR_MS;

export type PromotionPlacement = "widget" | "carousel";
export type DealKind = "flash" | "ending-soon";
export type FlashDealIssue =
  "no-code" | "no-dates" | "code-outlives-deal" | "code-starts-late" | "too-long";

export type PlacementInput = Pick<
  PromotionRow,
  "productId" | "bundleId" | "categoryId" | "discountCodeId" | "startsAt" | "endsAt"
> & {
  discountCode?: { startsAt: Date; endsAt: Date | null } | null;
};

/** The first rule a promotion fails to be a Flash Deal, in the R1 order; null when it qualifies. */
export function flashDealIssue(p: PlacementInput): FlashDealIssue | null {
  const code = p.discountCode;
  if (p.discountCodeId === null || !code) return "no-code";
  if (p.startsAt === null || p.endsAt === null) return "no-dates";
  if (code.endsAt === null || code.endsAt.getTime() > p.endsAt.getTime()) {
    return "code-outlives-deal";
  }
  if (code.startsAt.getTime() > p.startsAt.getTime()) return "code-starts-late";
  if (p.endsAt.getTime() - p.startsAt.getTime() > FLASH_DEAL_MAX_MS) return "too-long";
  return null;
}

/** When a long deal joins the panel as "Ending soon": its end less `FLASH_DEAL_MAX_HOURS`. */
export function endingSoonFrom(endsAt: Date): Date {
  return new Date(endsAt.getTime() - FLASH_DEAL_MAX_MS);
}

export function dealKind(p: PlacementInput, now: Date): DealKind | null {
  const issue = flashDealIssue(p);
  if (issue === null) return "flash";
  if (issue !== "too-long" || p.endsAt === null) return null;
  const t = now.getTime();
  return t >= endingSoonFrom(p.endsAt).getTime() && t < p.endsAt.getTime() ? "ending-soon" : null;
}

export function promotionPlacement(p: PlacementInput, now: Date): PromotionPlacement {
  return dealKind(p, now) === null ? "carousel" : "widget";
}

/** Plain-words reasons for the staff placement line (R29). One per issue, checked by a test. */
export const FLASH_DEAL_ISSUE_REASONS: Record<FlashDealIssue, string> = {
  "no-code": "no discount code",
  "no-dates": "no start and end date",
  "code-outlives-deal": "its code stays valid after the deal ends",
  "code-starts-late": "its code starts after the deal",
  "too-long": "runs longer than 72 hours",
};

const UK_DATE_TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** "Sun 22 Dec, 11:59 pm" in UK time, whatever the server's own time zone. */
export function ukDateTime(d: Date): string {
  const parts = Object.fromEntries(UK_DATE_TIME.formatToParts(d).map((p) => [p.type, p.value]));
  return `${parts.weekday} ${parts.day} ${parts.month}, ${parts.hour}:${parts.minute} ${String(parts.dayPeriod).toLowerCase()}`;
}

/**
 * The staff placement line (R29): where the promotion shows right now, and why it is not a Flash
 * Deal. A long deal that will join the panel says when.
 */
export function placementSummary(p: PlacementInput, now: Date): string {
  const kind = dealKind(p, now);
  if (kind === "flash") return "Flash Deal";
  if (kind === "ending-soon") return "Flash Deals panel · Ending soon";
  const issue = flashDealIssue(p);
  const reason = issue === null ? "" : FLASH_DEAL_ISSUE_REASONS[issue];
  if (issue === "too-long" && p.endsAt && now.getTime() < endingSoonFrom(p.endsAt).getTime()) {
    return `Carousel · ${reason}; moves to Flash Deals as Ending soon on ${ukDateTime(endingSoonFrom(p.endsAt))}`;
  }
  return reason ? `Carousel · ${reason}` : "Carousel";
}

/**
 * True for a promotion that started (or, with no start date, was created) at or before `now` and
 * less than `NEW_DEAL_DAYS` before it. "New" is a factual claim with no time pressure, so it is only
 * ever a carousel badge (R30).
 */
export function isNewPromotion(
  p: Pick<PromotionRow, "startsAt" | "createdAt">,
  now: Date,
): boolean {
  const start = (p.startsAt ?? p.createdAt).getTime();
  const t = now.getTime();
  return start <= t && t - start < NEW_DEAL_DAYS * 24 * HOUR_MS;
}
