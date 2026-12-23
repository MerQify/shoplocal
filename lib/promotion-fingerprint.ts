/**
 * #1872 — a short fingerprint of a promotion's customer-facing content. A visitor who hid an offer
 * sees it again in the same session only when this changes: a material edit (heading, description,
 * picture, badge, button text, link or the code's offer). Priority, dates, the active switch and
 * targeting are deliberately left out, so an administrative change never re-shows a hidden offer.
 *
 * FNV-1a, 32 bits: not a security hash, only a change detector that fits in the session cookie.
 */
import type { PromotionRow } from "@/lib/repositories/promotions";

export type FingerprintInput = Pick<
  PromotionRow,
  "headline" | "subtitle" | "imageKey" | "badgeText" | "callToActionText" | "linkUrl"
> & {
  discountCode?: Pick<
    NonNullable<PromotionRow["discountCode"]>,
    "code" | "kind" | "value" | "minSubtotalPence"
  > | null;
};

export function promotionFingerprint(p: FingerprintInput): string {
  const code = p.discountCode ?? null;
  const material = JSON.stringify([
    p.headline,
    p.subtitle,
    p.imageKey,
    p.badgeText,
    p.callToActionText,
    p.linkUrl,
    code?.code ?? null,
    code?.kind ?? null,
    code?.value ?? null,
    code?.minSubtotalPence ?? null,
  ]);
  return fnv1aHex(material);
}

/** FNV-1a, 32 bits, as 8 hex characters. Shared with the festive bonus card's fingerprint (#1910). */
export function fnv1aHex(material: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < material.length; i++) {
    hash ^= material.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}
