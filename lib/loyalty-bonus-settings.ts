import { calendarDayToUtcMidnight } from "@/lib/local-datetime";
import { poundsToPence } from "@/lib/referral-offer-settings";

/**
 * #1908 R6 — validating `/staff/loyalty`'s Festive bonus periods and Example order amounts forms. A
 * plain module, not `"use server"`: a server-action file may export only async functions, and the
 * forms and tests need these too.
 */

export const BONUS_NAME_FIELD = "bonusName";
export const BONUS_START_FIELD = "bonusStart";
export const BONUS_END_FIELD = "bonusEnd";
export const BONUS_ID_FIELD = "bonusId";
export const EXAMPLE_AMOUNTS_FIELD = "exampleAmounts";

export const BONUS_NAME_MAX = 60;
export const EXAMPLE_AMOUNTS_MAX = 10;
export const EXAMPLE_AMOUNT_MIN_PENCE = 100;
export const EXAMPLE_AMOUNT_MAX_PENCE = 100000;

export const LOYALTY_BONUS_ERRORS = {
  name: "Enter a name of up to 60 characters.",
  dates: "The first day must be on or before the last day.",
  amounts: "Enter 1 to 10 amounts from £1 to £1,000, separated by commas.",
} as const;

export interface LoyaltySettingFormState {
  error: string | null;
  saved: boolean;
}

export const initialLoyaltySettingFormState: LoyaltySettingFormState = {
  error: null,
  saved: false,
};

export type BonusPeriodParse =
  | { ok: true; period: { name: string; startDay: string; endDay: string } }
  | { ok: false; error: string };

/** A name (1-60 characters, trimmed) and two `YYYY-MM-DD` days with the first on or before the last. */
export function parseBonusPeriod(form: FormData): BonusPeriodParse {
  const name = String(form.get(BONUS_NAME_FIELD) ?? "").trim();
  if (name.length === 0 || name.length > BONUS_NAME_MAX) {
    return { ok: false, error: LOYALTY_BONUS_ERRORS.name };
  }
  const startDay = String(form.get(BONUS_START_FIELD) ?? "").trim();
  const endDay = String(form.get(BONUS_END_FIELD) ?? "").trim();
  if (
    !calendarDayToUtcMidnight(startDay) ||
    !calendarDayToUtcMidnight(endDay) ||
    startDay > endDay
  ) {
    return { ok: false, error: LOYALTY_BONUS_ERRORS.dates };
  }
  return { ok: true, period: { name, startDay, endDay } };
}

export type ExampleAmountsParse =
  { ok: true; amountsPence: number[] } | { ok: false; error: string };

/** "25, 49, 50" → [2500, 4900, 5000]: 1-10 amounts, each £1-£1,000, duplicates dropped, ascending. */
export function parseExampleAmounts(form: FormData): ExampleAmountsParse {
  const parts = String(form.get(EXAMPLE_AMOUNTS_FIELD) ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "");
  const pence = parts.map(poundsToPence);
  if (
    parts.length === 0 ||
    pence.some((p) => p === null || p < EXAMPLE_AMOUNT_MIN_PENCE || p > EXAMPLE_AMOUNT_MAX_PENCE)
  ) {
    return { ok: false, error: LOYALTY_BONUS_ERRORS.amounts };
  }
  const unique = [...new Set(pence as number[])].sort((a, b) => a - b);
  if (unique.length > EXAMPLE_AMOUNTS_MAX)
    return { ok: false, error: LOYALTY_BONUS_ERRORS.amounts };
  return { ok: true, amountsPence: unique };
}

/** Pence → the "25, 49.50" an input shows. */
export function formatExampleAmounts(amountsPence: readonly number[]): string {
  return amountsPence
    .map((p) => (p % 100 === 0 ? String(p / 100) : (p / 100).toFixed(2)))
    .join(", ");
}

// ---- #1913 — a bonus period's picture (upload or Generate with AI) ------------------------------

/** Every picture a store's periods may use lives under this prefix; anything else is refused. */
export function bonusImageKeyPrefix(vendorId: string): string {
  return `loyalty-bonus/${vendorId}/`;
}

export const BONUS_IMAGE_MESSAGES = {
  refused: "You don't have permission to change this store's loyalty settings.",
  badKey: "That picture can't be used.",
  noPeriod: "That bonus period no longer exists.",
} as const;

/** Where a picture came from: an AI picture is flagged for review until approved (#1535). */
export type BonusImageSource = "upload" | "ai";

export type BonusImageActionResult = { ok: true } | { ok: false; error: string };
