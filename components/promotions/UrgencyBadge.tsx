import { Icon } from "@/components/icons/Icon";
import { URGENCY_BADGES, type UrgencyTier } from "@/lib/promotion-placement";

/**
 * #1896 R11 — one fixed colour per tier, from the urgency tokens in `tokens.css`. Each text/background
 * pair is held to 4.5:1 by `tests/design-tokens-contrast.test.ts`.
 */
const TIER_CLASSES: Record<UrgencyTier, string> = {
  "last-chance": "bg-urgency-red text-white",
  flash: "bg-urgency-yellow text-urgency-ink",
  hurry: "bg-urgency-yellow text-urgency-ink",
  "within-week": "bg-urgency-orange text-white",
  "dont-miss": "bg-urgency-purple text-white",
};

/** The Ending Soon badge: the tier's icon and label on its colour. */
export function UrgencyBadge({ tier, className = "" }: { tier: UrgencyTier; className?: string }) {
  const badge = URGENCY_BADGES[tier];
  return (
    <span
      data-urgency={tier}
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-extrabold shadow-sm ${TIER_CLASSES[tier]} ${className}`}
    >
      <Icon name={badge.icon} className="h-4 w-4" />
      {badge.label}
    </span>
  );
}
