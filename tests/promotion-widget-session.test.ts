import { describe, expect, it } from "vitest";
import {
  EMPTY_WIDGET_SESSION,
  hidePromotion,
  isPromotionHidden,
  MAX_HIDDEN_PROMOTIONS,
  parseWidgetSession,
  serialiseWidgetSession,
  widgetSessionCookie,
} from "@/lib/promotion-widget-session";

const ID = "3f2b8c1e-0d4a-4b7e-9a51-6c2d8e9f1a20";

describe("promotion widget session cookie (#1872 R12, R13)", () => {
  it("round-trips the auto-expanded flag and hidden pairs", () => {
    const state = { autoExpanded: true, hidden: [{ id: ID, fingerprint: "0a1b2c3d" }] };
    expect(parseWidgetSession(serialiseWidgetSession(state))).toEqual(state);
    expect(parseWidgetSession(serialiseWidgetSession(EMPTY_WIDGET_SESSION))).toEqual(
      EMPTY_WIDGET_SESSION,
    );
  });

  it("keeps at most 20 pairs, dropping the oldest when a 21st is added", () => {
    let state = EMPTY_WIDGET_SESSION;
    for (let i = 0; i <= MAX_HIDDEN_PROMOTIONS; i++) {
      state = hidePromotion(state, `p-${i}`, "00000000");
    }
    expect(MAX_HIDDEN_PROMOTIONS).toBe(20);
    expect(state.hidden).toHaveLength(20);
    expect(state.hidden[0].id).toBe("p-1");
    expect(state.hidden[19].id).toBe("p-20");
    expect(parseWidgetSession(serialiseWidgetSession(state)).hidden).toHaveLength(20);
  });

  it("hiding the same offer again replaces its fingerprint instead of adding a pair", () => {
    const once = hidePromotion(EMPTY_WIDGET_SESSION, ID, "11111111");
    const twice = hidePromotion(once, ID, "22222222");
    expect(twice.hidden).toEqual([{ id: ID, fingerprint: "22222222" }]);
  });

  it.each([
    "",
    "garbage",
    "2.1",
    "1.x",
    "1.1.not-a-pair",
    `1.1.${ID}~ZZZZZZZZ`,
    `1.0.${ID}~0a1b2c3d.bad`,
  ])("parses malformed or foreign value %j as empty", (raw) => {
    expect(parseWidgetSession(raw)).toEqual(EMPTY_WIDGET_SESSION);
  });

  it("parses a missing cookie as empty", () => {
    expect(parseWidgetSession(undefined)).toEqual(EMPTY_WIDGET_SESSION);
    expect(parseWidgetSession(null)).toEqual(EMPTY_WIDGET_SESSION);
  });

  it("writes a session cookie: no max-age and no expires, in any case", () => {
    const cookie = widgetSessionCookie({ autoExpanded: true, hidden: [] });
    expect(cookie.startsWith("store_promo_widget=1.1;")).toBe(true);
    expect(cookie).toContain("; path=/; SameSite=Lax; Secure");
    expect(cookie.toLowerCase()).not.toContain("max-age");
    expect(cookie.toLowerCase()).not.toContain("expires");
  });

  it("treats an offer as hidden only while both id and fingerprint match", () => {
    const state = hidePromotion(EMPTY_WIDGET_SESSION, ID, "0a1b2c3d");
    expect(isPromotionHidden(state, ID, "0a1b2c3d")).toBe(true);
    expect(isPromotionHidden(state, ID, "ffffffff")).toBe(false);
    expect(isPromotionHidden(state, "other", "0a1b2c3d")).toBe(false);
  });
});
