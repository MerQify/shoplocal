# Offer cards: buttons never clipped, equal card heights in rows (requirements)

Issue #1831. Narrative, measurements and exclusions: `plan.md`.

**Equal heights**

R1. Neither `BundleCard`'s root `<li>` nor `ProductCard`'s root element carries `h-full`; both keep
    `skew-card-wrap`.
R2. In a `HorizontalScroller` row, every card is the same height as the tallest card in that row,
    at a phone width (cards 160px) and at desktop width.

**Bundle card layout**

R3. The bundle card's price block and its button are stacked, not side by side: the button is full
    width of the card's content area and its label stays on one line.
R4. The button is at least 44px tall below `lg` (`min-h-tap`) and keeps its compact size from `lg`.
    It carries `data-tap-surface="bundle-card"`.
R5. At a 160px card, no part of the button lies outside the card's box, and the page has no
    horizontal overflow.
R6. When the bundle saves money, the image shows a badge with `savingLabel(regular, total)` in the
    product card's markdown-badge style, and the text "Save £X" stays under the price.
R7. The bundle name and the tagline are each clamped to two lines.
R8. The count above the price is the sum of the available items' quantities ("4 items"; "1 item"
    for one).

**Unchanged**

R9. The button still posts `bundleId` to `addBundleToCart`; its label is still "Buy this offer"
    with a saving and "Add all N to basket" without (N is now R8's count).
R10. `CHANGELOG.md` updated. `lint`, `typecheck`, `format:check` and `vitest` are green.
