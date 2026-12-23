/**
 * #1913 R9 — what `/staff/loyalty`'s "What shoppers see" section shows, from the saved settings.
 * Pure: the page reads the data the Rewards panel and the Ending Soon service read, and these turn
 * it into the two rewards-card states and the bonus card.
 */
import {
  activeBonusPeriod,
  nextBonusPeriod,
  type LoyaltyRatesData,
  type LoyaltyTier,
} from "@/lib/loyalty";
import { parseLocalInput } from "@/lib/local-datetime";
import { festiveBonusCard, type FestiveBonusCard } from "@/lib/festive-bonus";
import type { StoredBonusPeriod } from "@/lib/repositories/loyalty-bonus";

/** The neutral name the preview uses when no period is set yet (the only literal period name). */
export const PREVIEW_PERIOD_NAME = "Special occasion";

/**
 * The rewards card as it reads on a bonus day: the active period, else the next one, else a
 * synthetic one-day period. Null for a store with no tiers (its card never changes).
 */
export function bonusDayRates(rates: LoyaltyRatesData): LoyaltyRatesData | null {
  if (rates.tiers.length === 0) return null;
  if (activeBonusPeriod(rates.periods, rates.today)) return rates;
  const next = nextBonusPeriod(rates.periods, rates.today);
  if (next) return { ...rates, today: next.startDay };
  return {
    ...rates,
    periods: [
      ...rates.periods,
      { name: PREVIEW_PERIOD_NAME, startDay: rates.today, endDay: rates.today },
    ],
  };
}

/**
 * The Ending Soon bonus card for the active period, or for the next one as it will look on its
 * first day (midday UK). Null with no active or upcoming period, or when the card would not show
 * (loyalty off, no tier above 1×).
 */
export function previewBonusCard(input: {
  loyaltyEnabled: boolean;
  pointsPerPoundEarned: number;
  tiers: readonly LoyaltyTier[];
  periods: readonly StoredBonusPeriod[];
  today: string;
  now: Date;
  cdnBaseUrl: string | null;
}): FestiveBonusCard | null {
  const active = activeBonusPeriod(input.periods, input.today);
  const next = active ? null : nextBonusPeriod(input.periods, input.today);
  const at = active ? input.now : next ? parseLocalInput(`${next.startDay}T12:00`) : null;
  if (!at) return null;
  return festiveBonusCard({
    loyaltyEnabled: input.loyaltyEnabled,
    pointsPerPoundEarned: input.pointsPerPoundEarned,
    tiers: input.tiers,
    periods: input.periods,
    now: at,
    cdnBaseUrl: input.cdnBaseUrl,
  });
}
