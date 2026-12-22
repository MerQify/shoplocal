/**
 * #1904 R6 — the one button style for a deal, wherever it appears: the deal card, the deal Quick View
 * and the Ending Soon panel. It is the product card's add control: full width, 44px (`min-h-tap`)
 * below `lg`, the action colour. The label is always the promotion's own `ctaLabel` (owner decision:
 * staff wording kept, style made consistent).
 *
 * `text-xs` below `sm`, as the bundle card's button (#1831): a phone grid card's body is ~105px wide
 * at 360px, where "Shop Now →" in `text-sm` wrapped to two lines and made the button 56px tall
 * (#1904 validation run 1). Deliberately NOT `whitespace-nowrap`: a long staff label must still wrap
 * rather than be clipped by the card's `overflow-hidden`.
 */
export const DEAL_BUTTON_CLASSES =
  "flex w-full min-h-tap lg:min-h-0 items-center justify-center gap-1 rounded-xl bg-action px-3 py-2 text-xs sm:text-sm text-center font-bold text-white transition-colors hover:bg-action-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2";
