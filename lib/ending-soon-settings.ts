import { z } from "zod";

/**
 * #1896 R21/R22 — the store's "Most Ending Soon deals shown": the bounds, the read-side clamp and the
 * `/staff/storefront` form's state. A plain module, not `features/admin/ending-soon.ts`, because a
 * `"use server"` file may export only async functions (#159).
 */

export const ENDING_SOON_MAX_DEALS_FIELD = "endingSoonMaxDeals";
export const ENDING_SOON_MAX_DEALS_MIN = 1;
export const ENDING_SOON_MAX_DEALS_MAX = 20;
/** The column default (`VendorConfig.endingSoonMaxDeals`). */
export const ENDING_SOON_MAX_DEALS_DEFAULT = 10;

export const ENDING_SOON_MAX_DEALS_ERROR = "Enter a whole number from 1 to 20.";

export const endingSoonMaxDealsSchema = z.coerce
  .number({ message: ENDING_SOON_MAX_DEALS_ERROR })
  .int({ message: ENDING_SOON_MAX_DEALS_ERROR })
  .min(ENDING_SOON_MAX_DEALS_MIN, { message: ENDING_SOON_MAX_DEALS_ERROR })
  .max(ENDING_SOON_MAX_DEALS_MAX, { message: ENDING_SOON_MAX_DEALS_ERROR });

/**
 * The stored value as the storefront uses it: rounded down, then held to 1-20. Anything that is not
 * a number (a missing row, a bad value) reads as the default, so a data problem never empties the
 * panel or floods it.
 */
export function clampEndingSoonMaxDeals(n: number | null | undefined): number {
  if (typeof n !== "number" || !Number.isFinite(n)) return ENDING_SOON_MAX_DEALS_DEFAULT;
  return Math.min(ENDING_SOON_MAX_DEALS_MAX, Math.max(ENDING_SOON_MAX_DEALS_MIN, Math.floor(n)));
}

export interface EndingSoonSettingsFormState {
  error: string | null;
  saved: boolean;
}

export const initialEndingSoonSettingsState: EndingSoonSettingsFormState = {
  error: null,
  saved: false,
};
