# Offer cards: buttons never clipped, equal card heights in rows (build notes)

Built 11 Dec 2026 in worktree `E:\GitRepositories\shoplocal-wt-offer` (branch
`fix/offer-card-mobile`), with its own `npm ci` (no schema change). The owner reported the fault
from the live site and asked for it ahead of other work. Propose was stated inline (one approach,
issue #1831) rather than held for approval.

## What changed and why

- `components/bundle/BundleCard.tsx`:
  - the `<li>` drops `h-full`;
  - the footer is a column: the count, then the price row (`flex-wrap`, so the struck-through
    price drops to its own line rather than overflowing), then "Save £X", then the form;
  - the button is `w-full whitespace-nowrap min-h-tap lg:min-h-0` and carries
    `data-tap-surface="bundle-card"`;
  - a saving badge on the image reuses the product card's markdown badge classes and
    `savingLabel`;
  - the name and tagline are `line-clamp-2`;
  - the count and "Add all N" use the total quantity.
- `components/product/ProductCard.tsx`: the outer `<div>` drops `h-full` (same cause).
- `tests/tap-targets.test.ts`: registers the new surface. `tests/offer-card-layout.test.tsx`: new,
  R1, R3, R4 and R6–R9.

## Measurements

The measuring tool is `scripts/verify-mobile-layout.ts` (headless Chrome at a real viewport). Card
box widths include the skew, so a 160px card measures about 172px.

- **Live, before (`7f1aa68`), 320/375/414px:** cards 1, 2, 3 and 8 of Value Bundles were 347, 297, 297 and 419px
  tall; the button was 52 × 64px and its box ended 2–6px past the card's right edge.
- **Local preview, after (dev database), desktop 1280px:** New Arrivals 8 cards, every wrapper and
  every card 348px (live today: 293 / 334 / 352px).
- **Not measured locally: the bundle card itself.** The dev database has no active bundles
  (`/bundles` says "No bundles are available right now"), and filling it would need a data file
  and activation on a shared database. R2 and R5 for bundles are measured on staging after the
  merge (validation.md says staging), before the promotion.

## Decisions taken during the build

- **The fix goes on the wrappers, not on `HorizontalScroller`.** The track already says
  `items-stretch`. The children were opting out.
- **The saving appears twice on purpose:** the badge is what people read first, and the text under
  the price keeps it readable without the image.
- **"Add all N" now counts units.** It adds every unit, so "Add all 4" for four chickens is the
  accurate label. No test asserted the old count.

## Deviations from the spec

- None in the code. Validation of R2 and R5 for the bundle card moves to staging (as validation.md
  already says), because the dev database has no bundles to render locally.

## Known-shaky areas

- Grids (`ProductGrid`) rely on grid items stretching by default. Every grid puts the card
  directly in the grid (checked: `/search`, `/categories/[slug]`, `/bundles`, `/whatsapp-offers`,
  `/account/favourites`).
- `/bundles/[slug]` renders one `BundleCard` alone; without `h-full` it is its content height,
  which is what a single card should be.
- Validated in the same session that built it. Not independent.

## Validation record (added at close-out, 12 Dec 2026)

- Promoted by PR #1835 (`f601939`, 11 Dec 2026; run 48735427898 approved with `#1833` linked).
- Live measurements matched staging: every card in a row 431px tall; the Buy this offer button
  130 × 44px on one line and inside its card. `#1831` and `#1833` closed and Done.
- Validated in the same session that built it. Not independent.
