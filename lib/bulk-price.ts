/**
 * #1786 — bulk price rules for /staff/products' sticky bar. Pure: no client, no request context, so
 * the preview, the repository write and the tests all compute the same number.
 *
 * Money is integer pence (CLAUDE.md, Schema rules). A percentage is applied to pence and rounded
 * half-up to a whole penny: 249 + 10% = 273.9 → 274. Rounding goes through tenths of a percent
 * held as integers, so no float ever reaches the result: the percentage is validated to one decimal
 * place, making `current × (1000 ± p×10)` an exact integer before the single division.
 */

export const PRICE_RULE_MODES = [
  "SET",
  "INCREASE_AMOUNT",
  "DECREASE_AMOUNT",
  "INCREASE_PERCENT",
  "DECREASE_PERCENT",
] as const;
export type PriceRuleMode = (typeof PRICE_RULE_MODES)[number];

export const PRICE_RULE_LABELS: Record<PriceRuleMode, string> = {
  SET: "Set price to (£)",
  INCREASE_AMOUNT: "Increase by (£)",
  DECREASE_AMOUNT: "Decrease by (£)",
  INCREASE_PERCENT: "Increase by (%)",
  DECREASE_PERCENT: "Decrease by (%)",
};

/** Pence for SET/±AMOUNT; tenths of a percent for ±PERCENT (10% = 100). */
export interface PriceRule {
  mode: PriceRuleMode;
  value: number;
}

/** £100,000.00 — the largest price a rule may produce, or a SET/amount may name (R9, R10). */
export const MAX_PRICE_PENCE = 10_000_000;
/** "All items matching the current filters" stops here (R11). */
export const MAX_BULK_PRICE_ITEMS = 2_000;

export type PriceRuleResult = { ok: true; newPence: number } | { ok: false; reason: string };

export function isPercentMode(mode: PriceRuleMode): boolean {
  return mode === "INCREASE_PERCENT" || mode === "DECREASE_PERCENT";
}

/** R9 — the new price for one item, or why it cannot take this rule. */
export function applyPriceRule(currentPence: number, rule: PriceRule): PriceRuleResult {
  let next: number;
  switch (rule.mode) {
    case "SET":
      next = rule.value;
      break;
    case "INCREASE_AMOUNT":
      next = currentPence + rule.value;
      break;
    case "DECREASE_AMOUNT":
      next = currentPence - rule.value;
      break;
    case "INCREASE_PERCENT":
    case "DECREASE_PERCENT": {
      const factor = rule.mode === "INCREASE_PERCENT" ? 1000 + rule.value : 1000 - rule.value;
      // Half-up on a non-negative integer numerator: floor((2n + d) / 2d).
      next = Math.floor((2 * currentPence * factor + 1000) / 2000);
      break;
    }
  }
  if (next <= 0) return { ok: false, reason: "The new price would be £0.00 or less" };
  if (next > MAX_PRICE_PENCE) return { ok: false, reason: "The new price would be over £100,000" };
  return { ok: true, newPence: next };
}

export type ParsedPriceRule = { ok: true; rule: PriceRule } | { ok: false; error: string };

/**
 * R10 — read the rule from what staff typed. Pounds for SET/amounts (up to 2 decimal places,
 * £0.01–£100,000.00); a percentage for ±% (up to 1 decimal place, 0.1–500, a decrease below 100).
 */
export function parsePriceRule(modeRaw: unknown, valueRaw: unknown): ParsedPriceRule {
  const mode = String(modeRaw ?? "") as PriceRuleMode;
  if (!PRICE_RULE_MODES.includes(mode))
    return { ok: false, error: "Choose how to change the price." };
  const text = String(valueRaw ?? "")
    .trim()
    .replace(/^£/, "")
    .replace(/%$/, "");
  if (text === "") return { ok: false, error: "Enter a value." };

  if (isPercentMode(mode)) {
    if (!/^\d+(\.\d)?$/.test(text)) {
      return {
        ok: false,
        error: "Enter a percentage with at most 1 decimal place, e.g. 10 or 12.5.",
      };
    }
    const tenths = Math.round(Number(text) * 10);
    const max = mode === "DECREASE_PERCENT" ? 999 : 5000;
    if (tenths < 1 || tenths > max) {
      return {
        ok: false,
        error:
          mode === "DECREASE_PERCENT"
            ? "A decrease must be between 0.1% and 99.9%."
            : "An increase must be between 0.1% and 500%.",
      };
    }
    return { ok: true, rule: { mode, value: tenths } };
  }

  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    return {
      ok: false,
      error: "Enter an amount in pounds with at most 2 decimal places, e.g. 2.49.",
    };
  }
  const [pounds, pence = ""] = text.split(".");
  const value = Number(pounds) * 100 + Number(pence.padEnd(2, "0"));
  if (value < 1 || value > MAX_PRICE_PENCE) {
    return { ok: false, error: "Enter an amount between £0.01 and £100,000.00." };
  }
  return { ok: true, rule: { mode, value } };
}

/** "+10%", "−£0.50", "£2.49" — the rule as the preview heading shows it. */
export function describePriceRule(rule: PriceRule): string {
  const money = (p: number) => `£${(p / 100).toFixed(2)}`;
  const pct = (t: number) => `${(t / 10).toString()}%`;
  switch (rule.mode) {
    case "SET":
      return `Set to ${money(rule.value)}`;
    case "INCREASE_AMOUNT":
      return `+${money(rule.value)}`;
    case "DECREASE_AMOUNT":
      return `−${money(rule.value)}`;
    case "INCREASE_PERCENT":
      return `+${pct(rule.value)}`;
    case "DECREASE_PERCENT":
      return `−${pct(rule.value)}`;
  }
}

/** R15 — a was-price survives only while the new price is still below it. */
export function keepsOriginalPrice(originalPrice: number | null, newPence: number): boolean {
  return originalPrice !== null && newPence < originalPrice;
}
