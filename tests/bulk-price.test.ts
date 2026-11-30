import { describe, expect, it } from "vitest";
import {
  applyPriceRule,
  describePriceRule,
  keepsOriginalPrice,
  parsePriceRule,
} from "@/lib/bulk-price";

describe("applyPriceRule (#1786 R9)", () => {
  it("sets a fixed price", () => {
    expect(applyPriceRule(249, { mode: "SET", value: 299 })).toEqual({ ok: true, newPence: 299 });
  });
  it("adds and subtracts an amount", () => {
    expect(applyPriceRule(249, { mode: "INCREASE_AMOUNT", value: 50 })).toEqual({
      ok: true,
      newPence: 299,
    });
    expect(applyPriceRule(249, { mode: "DECREASE_AMOUNT", value: 50 })).toEqual({
      ok: true,
      newPence: 199,
    });
  });
  it("rounds a percentage half-up to the penny", () => {
    expect(applyPriceRule(249, { mode: "INCREASE_PERCENT", value: 100 })).toEqual({
      ok: true,
      newPence: 274,
    });
    expect(applyPriceRule(250, { mode: "DECREASE_PERCENT", value: 100 })).toEqual({
      ok: true,
      newPence: 225,
    });
    // 105 × 1.05 = 110.25 → 110; 150 × 1.05 = 157.5 → 158 (exactly half rounds up)
    expect(applyPriceRule(105, { mode: "INCREASE_PERCENT", value: 50 })).toEqual({
      ok: true,
      newPence: 110,
    });
    expect(applyPriceRule(150, { mode: "INCREASE_PERCENT", value: 50 })).toEqual({
      ok: true,
      newPence: 158,
    });
    // 12.5% of 199 = 24.875 → 199 + 24.875 = 223.875 → 224
    expect(applyPriceRule(199, { mode: "INCREASE_PERCENT", value: 125 })).toEqual({
      ok: true,
      newPence: 224,
    });
  });
  it("refuses a result of £0.00 or less", () => {
    expect(applyPriceRule(100, { mode: "DECREASE_AMOUNT", value: 100 }).ok).toBe(false);
    expect(applyPriceRule(1, { mode: "DECREASE_PERCENT", value: 600 }).ok).toBe(false);
  });
  it("refuses a result over £100,000", () => {
    expect(applyPriceRule(9_999_999, { mode: "INCREASE_AMOUNT", value: 2 }).ok).toBe(false);
    expect(applyPriceRule(9_999_999, { mode: "INCREASE_AMOUNT", value: 1 })).toEqual({
      ok: true,
      newPence: 10_000_000,
    });
  });
});

describe("parsePriceRule (#1786 R10)", () => {
  it("reads pounds to pence", () => {
    expect(parsePriceRule("SET", "2.49")).toEqual({ ok: true, rule: { mode: "SET", value: 249 } });
    expect(parsePriceRule("SET", "£3")).toEqual({ ok: true, rule: { mode: "SET", value: 300 } });
    expect(parsePriceRule("INCREASE_AMOUNT", "0.5")).toEqual({
      ok: true,
      rule: { mode: "INCREASE_AMOUNT", value: 50 },
    });
  });
  it("enforces the amount boundaries", () => {
    expect(parsePriceRule("SET", "0.00").ok).toBe(false);
    expect(parsePriceRule("SET", "0.01").ok).toBe(true);
    expect(parsePriceRule("SET", "100000.00").ok).toBe(true);
    expect(parsePriceRule("SET", "100000.01").ok).toBe(false);
    expect(parsePriceRule("SET", "2.499").ok).toBe(false);
    expect(parsePriceRule("SET", "-1").ok).toBe(false);
    expect(parsePriceRule("SET", "abc").ok).toBe(false);
  });
  it("reads a percentage to tenths and enforces its boundaries", () => {
    expect(parsePriceRule("INCREASE_PERCENT", "10")).toEqual({
      ok: true,
      rule: { mode: "INCREASE_PERCENT", value: 100 },
    });
    expect(parsePriceRule("INCREASE_PERCENT", "12.5%")).toEqual({
      ok: true,
      rule: { mode: "INCREASE_PERCENT", value: 125 },
    });
    expect(parsePriceRule("INCREASE_PERCENT", "0.05").ok).toBe(false);
    expect(parsePriceRule("INCREASE_PERCENT", "0.1").ok).toBe(true);
    expect(parsePriceRule("INCREASE_PERCENT", "500").ok).toBe(true);
    expect(parsePriceRule("INCREASE_PERCENT", "500.1").ok).toBe(false);
    expect(parsePriceRule("DECREASE_PERCENT", "99.9").ok).toBe(true);
    expect(parsePriceRule("DECREASE_PERCENT", "100").ok).toBe(false);
  });
  it("refuses an unknown mode or an empty value", () => {
    expect(parsePriceRule("DOUBLE", "2").ok).toBe(false);
    expect(parsePriceRule("SET", "").ok).toBe(false);
  });
});

describe("describePriceRule and keepsOriginalPrice", () => {
  it("describes each mode", () => {
    expect(describePriceRule({ mode: "INCREASE_PERCENT", value: 100 })).toBe("+10%");
    expect(describePriceRule({ mode: "DECREASE_AMOUNT", value: 50 })).toBe("−£0.50");
    expect(describePriceRule({ mode: "SET", value: 249 })).toBe("Set to £2.49");
  });
  it("keeps a was-price only while the new price is below it (R15)", () => {
    expect(keepsOriginalPrice(300, 280)).toBe(true);
    expect(keepsOriginalPrice(300, 300)).toBe(false);
    expect(keepsOriginalPrice(300, 320)).toBe(false);
    expect(keepsOriginalPrice(null, 100)).toBe(false);
  });
});
