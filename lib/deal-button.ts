/**
 * #1904 R6 — the one button style for a deal, wherever it appears: the deal card, the deal Quick View
 * and the Ending Soon panel. It is the product card's add control: full width, 44px (`min-h-tap`)
 * below `lg`, the action colour. The label is always the promotion's own `ctaLabel` (owner decision:
 * staff wording kept, style made consistent).
 */
export const DEAL_BUTTON_CLASSES =
  "flex w-full min-h-tap lg:min-h-0 items-center justify-center gap-1 rounded-xl bg-action px-3 py-2 text-sm font-bold text-white transition-colors hover:bg-action-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2";
