/**
 * #1872 — the Flash Deals panel's session memory, in the `store_promo_widget` cookie.
 *
 * Value: `1.<auto-expanded 0|1>[.<id>~<fingerprint>]…`, at most `MAX_HIDDEN_PROMOTIONS` pairs,
 * oldest dropped first. Written with no `Max-Age` and no `Expires`, so the browser deletes it when
 * the session ends, and shared by every tab. Anything that does not parse is treated as empty.
 *
 * Client-safe: nothing here reads request context. The cookie is never read on the server.
 */
import { browserCookieJar, PROMO_WIDGET_COOKIE } from "@/lib/storage-keys";

export const MAX_HIDDEN_PROMOTIONS = 20;
const VERSION = "1";
const PAIR = /^([A-Za-z0-9-]{1,64})~([0-9a-f]{8})$/;

export interface HiddenPromotion {
  id: string;
  fingerprint: string;
}

export interface WidgetSessionState {
  autoExpanded: boolean;
  hidden: HiddenPromotion[];
}

export const EMPTY_WIDGET_SESSION: WidgetSessionState = { autoExpanded: false, hidden: [] };

export function parseWidgetSession(raw: string | null | undefined): WidgetSessionState {
  if (!raw) return EMPTY_WIDGET_SESSION;
  const [version, flag, ...pairs] = raw.split(".");
  if (version !== VERSION || (flag !== "0" && flag !== "1")) return EMPTY_WIDGET_SESSION;
  const hidden: HiddenPromotion[] = [];
  for (const pair of pairs) {
    const match = PAIR.exec(pair);
    if (!match) return EMPTY_WIDGET_SESSION;
    hidden.push({ id: match[1], fingerprint: match[2] });
  }
  return { autoExpanded: flag === "1", hidden: hidden.slice(-MAX_HIDDEN_PROMOTIONS) };
}

export function serialiseWidgetSession(state: WidgetSessionState): string {
  return [
    VERSION,
    state.autoExpanded ? "1" : "0",
    ...state.hidden
      .filter((h) => PAIR.test(`${h.id}~${h.fingerprint}`))
      .slice(-MAX_HIDDEN_PROMOTIONS)
      .map((h) => `${h.id}~${h.fingerprint}`),
  ].join(".");
}

/** The whole `document.cookie` assignment. Deliberately no `Max-Age` and no `Expires`. */
export function widgetSessionCookie(state: WidgetSessionState): string {
  return `${PROMO_WIDGET_COOKIE}=${serialiseWidgetSession(state)}; path=/; SameSite=Lax; Secure`;
}

/** Adds a hidden offer, replacing an older entry for the same id, dropping the oldest past 20. */
export function hidePromotion(
  state: WidgetSessionState,
  id: string,
  fingerprint: string,
): WidgetSessionState {
  const hidden = [...state.hidden.filter((h) => h.id !== id), { id, fingerprint }];
  return { ...state, hidden: hidden.slice(-MAX_HIDDEN_PROMOTIONS) };
}

/** Hidden only while BOTH match: a materially edited offer has a new fingerprint and shows again. */
export function isPromotionHidden(
  state: WidgetSessionState,
  id: string,
  fingerprint: string,
): boolean {
  return state.hidden.some((h) => h.id === id && h.fingerprint === fingerprint);
}

/** Reads the cookie fresh: another tab may have written it. */
export function readWidgetSession(): WidgetSessionState {
  return parseWidgetSession(browserCookieJar().get(PROMO_WIDGET_COOKIE)?.value);
}

export function writeWidgetSession(state: WidgetSessionState): void {
  document.cookie = widgetSessionCookie(state);
}
