/**
 * #1910 — the festive bonus card shown first in the Ending Soon panel and the Shop page's Ending Soon
 * row while one of the store's bonus periods (#1908) runs. Pure and client-safe: the service builds
 * it from the store's settings, and the components only render it.
 */
import { formatPrice } from "@/components/product/format-price";
import {
  activeBonusPeriod,
  DEFAULT_MULTIPLIER_BPS,
  formatBonusDay,
  formatPointsRate,
  type LoyaltyTier,
} from "@/lib/loyalty";
import { addCalendarDays, calendarDayInZone, parseLocalInput } from "@/lib/local-datetime";
import {
  daysLeft,
  ENDING_SOON_DAYS,
  URGENCY_BADGES,
  type UrgencyTier,
} from "@/lib/promotion-placement";
import { fnv1aHex } from "@/lib/promotion-fingerprint";
import type { StoredBonusPeriod } from "@/lib/repositories/loyalty-bonus";
import { composePublicUrl } from "@/lib/storage";

export interface FestiveBonusCard {
  /** `bonus-<period id>`: the session cookie's id, so it is hidden like a deal. */
  id: string;
  headline: string;
  tierLines: string[];
  endsLabel: string;
  urgency: UrgencyTier | null;
  urgencyLabel: string | null;
  /** #1913 — the period's own picture, or null for the rewards medallion. */
  imageUrl: string | null;
  fingerprint: string;
}

export interface FestiveBonusInput {
  loyaltyEnabled: boolean;
  pointsPerPoundEarned: number;
  tiers: readonly LoyaltyTier[];
  periods: readonly StoredBonusPeriod[];
  now: Date;
  /** #1913 — composes the picture's URL at read time (ADR-003); null shows the medallion. */
  cdnBaseUrl: string | null;
}

/** The start of the UK day after `endDay`: the instant the bonus stops (inclusive last day). */
export function bonusEndsAt(endDay: string): Date | null {
  return parseLocalInput(`${addCalendarDays(endDay, 1)}T00:00`);
}

/**
 * R2 — the Ending Soon badges, counted to the bonus's end. Never "Flash Deal!": a bonus period is
 * not a short flash sale. More than 14 days left has no badge.
 */
export function bonusUrgencyTier(endDay: string, now: Date): UrgencyTier | null {
  const end = bonusEndsAt(endDay);
  if (!end || end.getTime() <= now.getTime()) return null;
  const days = daysLeft(end, now);
  if (days > ENDING_SOON_DAYS) return null;
  if (days <= 1) return "last-chance";
  if (days <= 3) return "hurry";
  if (days <= 7) return "within-week";
  return "dont-miss";
}

/** R1 — the card, or null unless loyalty is on, a tier beats 1× and a period runs today (UK). */
export function festiveBonusCard(input: FestiveBonusInput): FestiveBonusCard | null {
  if (!input.loyaltyEnabled) return null;
  const tiers = input.tiers
    .filter((t) => t.multiplierBps > DEFAULT_MULTIPLIER_BPS)
    .sort((a, b) => a.thresholdPence - b.thresholdPence);
  if (tiers.length === 0) return null;
  const today = calendarDayInZone(input.now);
  const active = activeBonusPeriod(input.periods, today);
  if (!active) return null;
  // `activeBonusPeriod` returns one of the inputs, so the stored id is on it.
  const period = active as StoredBonusPeriod;

  const urgency = bonusUrgencyTier(period.endDay, input.now);
  return {
    id: `bonus-${period.id}`,
    headline: `${period.name} bonus`,
    tierLines: tiers.map(
      (t) =>
        `${t.name}: ${formatPointsRate(input.pointsPerPoundEarned, t.multiplierBps)} points per £1 on orders of ${formatPrice(t.thresholdPence)} or more.`,
    ),
    endsLabel: `Ends ${formatBonusDay(period.endDay)}`,
    urgency,
    urgencyLabel: urgency ? URGENCY_BADGES[urgency].label : null,
    imageUrl:
      period.imageKey && input.cdnBaseUrl
        ? composePublicUrl(input.cdnBaseUrl, period.imageKey)
        : null,
    fingerprint: fnv1aHex(
      JSON.stringify([
        period.id,
        period.name,
        period.startDay,
        period.endDay,
        input.pointsPerPoundEarned,
        period.imageKey ?? null,
        tiers.map((t) => [t.key, t.name, t.thresholdPence, t.multiplierBps]),
      ]),
    ),
  };
}
