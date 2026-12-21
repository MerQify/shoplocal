/**
 * #1872, #1896 — where a live promotion appears on the storefront, and the urgency badge it carries.
 * Pure: decided only by the promotion row (and the request time), so no schema change and no staff
 * setting can switch an urgency badge on for a promotion that fails the test.
 *
 * The panel is titled "Ending Soon", and every badge ("Last Chance!", "Flash Deal!", …) tells a
 * shopper the saving is real and ends soon. A false time-limit claim is banned outright by the DMCC
 * Act 2024, Schedule 20 paragraph 7, and the CMA's guidance (CMA207, "Using urgency and price
 * reduction claims online") names deals that run past their stated end. So only a deal the data
 * proves will end qualifies (owner decisions, 20 and 21 Dec 2026): a discount code, fixed dates, and
 * a code that starts no later and ends no later than the deal. A qualifying deal is in Ending Soon
 * during its last `ENDING_SOON_DAYS`; everything else goes to the carousel, which makes no time
 * claim. A promotion never appears in both. Rationale: `specs/2026-12-21-ending-soon/plan.md`.
 */
import type { IconName } from "@/components/icons/registry";
import type { PromotionRow } from "@/lib/repositories/promotions";

export const ENDING_SOON_DAYS = 14;
/** "Flash Deal!" is only for a deal whose whole run is at most this long (#1896 R3). */
export const FLASH_DEAL_MAX_HOURS = 72;
export const NEW_DEAL_DAYS = 3;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const FLASH_DEAL_MAX_MS = FLASH_DEAL_MAX_HOURS * HOUR_MS;
const ENDING_SOON_MS = ENDING_SOON_DAYS * DAY_MS;

export type PromotionPlacement = "widget" | "carousel";
export type UrgencyTier = "last-chance" | "flash" | "hurry" | "within-week" | "dont-miss";
export type EndingSoonIssue = "no-code" | "no-dates" | "code-outlives-deal" | "code-starts-late";

export type PlacementInput = Pick<
  PromotionRow,
  "productId" | "bundleId" | "categoryId" | "discountCodeId" | "startsAt" | "endsAt"
> & {
  discountCode?: { startsAt: Date; endsAt: Date | null } | null;
};

/** The first rule a promotion fails to be an Ending Soon deal, in the R1 order; null when it qualifies. */
export function endingSoonIssue(p: PlacementInput): EndingSoonIssue | null {
  const code = p.discountCode;
  if (p.discountCodeId === null || !code) return "no-code";
  if (p.startsAt === null || p.endsAt === null) return "no-dates";
  if (code.endsAt === null || code.endsAt.getTime() > p.endsAt.getTime()) {
    return "code-outlives-deal";
  }
  if (code.startsAt.getTime() > p.startsAt.getTime()) return "code-starts-late";
  return null;
}

/** Whole days left, rounded up: 1 ms to 24 h is 1 day (#1896 R3). */
export function daysLeft(endsAt: Date, now: Date): number {
  return Math.ceil((endsAt.getTime() - now.getTime()) / DAY_MS);
}

/** When a qualifying deal joins Ending Soon: its end less `ENDING_SOON_DAYS`. */
export function endingSoonFrom(endsAt: Date): Date {
  return new Date(endsAt.getTime() - ENDING_SOON_MS);
}

/** The deal's urgency badge at `now`, or null when it is not in Ending Soon (#1896 R3). */
export function urgencyTier(p: PlacementInput, now: Date): UrgencyTier | null {
  if (endingSoonIssue(p) !== null || p.endsAt === null) return null;
  if (p.endsAt.getTime() <= now.getTime()) return null;
  const days = daysLeft(p.endsAt, now);
  if (days > ENDING_SOON_DAYS) return null;
  if (days <= 1) return "last-chance";
  if (days <= 3) {
    const short =
      p.startsAt !== null && p.endsAt.getTime() - p.startsAt.getTime() <= FLASH_DEAL_MAX_MS;
    return short ? "flash" : "hurry";
  }
  if (days <= 7) return "within-week";
  return "dont-miss";
}

/** Each tier's badge text and registry icon (#1896 R4). Colours live in `UrgencyBadge`. */
export const URGENCY_BADGES: Record<UrgencyTier, { label: string; icon: IconName }> = {
  "last-chance": { label: "Last Chance!", icon: "flame" },
  flash: { label: "Flash Deal!", icon: "lightning" },
  hurry: { label: "Hurry, Ends Soon!", icon: "lightning" },
  "within-week": { label: "Ends Within a Week!", icon: "clock" },
  "dont-miss": { label: "Don't Miss Out!", icon: "timer" },
};

export function promotionPlacement(p: PlacementInput, now: Date): PromotionPlacement {
  return urgencyTier(p, now) === null ? "carousel" : "widget";
}

/** Plain-words reasons for the staff placement line (R6). One per issue, checked by a test. */
export const ENDING_SOON_ISSUE_REASONS: Record<EndingSoonIssue, string> = {
  "no-code": "no discount code",
  "no-dates": "no start and end date",
  "code-outlives-deal": "its code stays valid after the deal ends",
  "code-starts-late": "its code starts after the deal",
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
 * The staff placement line (#1896 R6): where the promotion shows right now, and why it is not in
 * Ending Soon. A qualifying deal that will join Ending Soon says when.
 */
export function placementSummary(p: PlacementInput, now: Date): string {
  const tier = urgencyTier(p, now);
  if (tier !== null) return `Ending Soon · ${URGENCY_BADGES[tier].label}`;
  const issue = endingSoonIssue(p);
  if (issue === null && p.endsAt && now.getTime() < endingSoonFrom(p.endsAt).getTime()) {
    return `Carousel · moves to Ending Soon on ${ukDateTime(endingSoonFrom(p.endsAt))}`;
  }
  return issue === null ? "Carousel" : `Carousel · ${ENDING_SOON_ISSUE_REASONS[issue]}`;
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
