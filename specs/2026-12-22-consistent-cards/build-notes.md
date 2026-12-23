# Consistent shopper cards (build notes)

Issue `#1904`.
- **Where:** worktree `E:\GitRepositories\shoplocal-wt-1889`, branch
  `feature/1904-consistent-cards`, off `docs/1902-post-ship`, which is `origin/staging` `0e00fb7d`
  plus the #1902 post-ship docs carried forward.
- **Commits:** spec `0fe3f633`, build `396f00cc`.
- **Release:** the owner decided on 22 Dec that this ships in **this** release. The staging → main
  promotion waits for it. There is no migration, so the staging merge falls under the standing
  approval.

## What changed and why

- **`components/product/quick-view-context.tsx`:** `DealQuickViewData`, `activeDeal` and
  `openDealQuickView` (R1). Each open clears the other two modes, and close clears all.
- **`components/product/QuickViewCardTriggers.tsx` (new, client):** the product card's triggers as
  shared parts, used by bundles and deals (the "reuse, don't reinvent" principle):
  - `QuickViewCardButtons(name, onOpen)`: the hover overlay plus the `sm:hidden` eye button;
  - `QuickViewEyeButton(name, onOpen, className)`: the 44px eye on its own;
  - `QuickViewTitleLink(href, onOpen, className)`: a plain left click opens Quick View; modified
    and middle clicks pass through.

  `components/bundle/BundleQuickViewTrigger.tsx` is now thin wrappers over them, with the same
  exports and behaviour (the #1897 tests pass unchanged). `ProductCard` is untouched (R8).
- **`components/promotions/DealQuickViewContent.tsx` (new, R3):** shown in deal mode, with no fetch.
  It also exports `NoDealImage`, the `ticket-percent` medallion fallback the card shares.
  `QuickViewDrawer` precedence is deal, then bundle, then product.
- **`components/promotions/DealCard.tsx` (now client, R4):**
  - `.skew-card-wrap` (`<div>` or `<li>` via `as`), then `Card variant="product"`;
  - the 4:3 box, always rendered, with `object-contain`;
  - `QuickViewCardButtons` in the box, and the title through `QuickViewTitleLink`;
  - `line-clamp-2` on the title and subtitle, the end date, and the button at `mt-auto`;
  - "Add £X more" and the terms note removed from the card.
  - **Data:** it builds a `DealQuickViewData` from the `DealCard`/`WidgetPromotion` fields
    explicitly, not by spreading the whole object.
- **`lib/deal-button.ts` (R6):** `DEAL_BUTTON_CLASSES`, used by the card, the drawer and the panel.
- **`AllDealsSection` (R5):** `ProductGrid as="ul"` with a required `density` prop. The categories
  page passes `profile?.productGridDensity ?? DEFAULT_PRODUCT_GRID_DENSITY`, as `/bundles` does.
- **`EndingSoonRow`:** `HorizontalScroller as="ul"` with the bundle row's item width.
- **`PromotionWidget` (R7):**
  - `useQuickView` and `openShown()`;
  - a `QuickViewEyeButton` in the picture box, or beside the heading when there is no picture;
  - the headline text is a `<button>` inside the `<h2>`;
  - the link uses `DEAL_BUTTON_CLASSES`.
- **Docs (R10):**
  - shopper guide 1.19.0: the Quick View bullet covers deals;
  - staff guide 2.37.0: "What a deal card shows (#1904)" in the Ending Soon section;
  - `specs/design-system.md` 1.32.0: the new section "Shopper detail cards: one shell, one Quick
    View (#1904)", the persistent rule.
- **Tests:**
  - **New:** `tests/consistent-cards.test.tsx`, 7 tests covering:
    - the context modes;
    - the drawer, full and minimal deal, no fetch, Escape;
    - the card shell, fit, clamps, medallion, triggers and Ctrl-click;
    - the panel triggers, and Escape leaving the panel open.
  - **Changed:** `tests/ending-soon-ui.test.tsx`. It gains the `density` fixture prop, and the
    single `getByRole("link")` became `getAllByRole("link")`, each still asserting the deal's
    `href`. The card now has two links, the title and the button. The assertion is kept.

**Fix after validation run 1 (22 Dec):** at 360 px a phone grid deal card's body is about 105px
wide, and "Shop Now →" in `text-sm` wrapped to two lines. The button was then 56px tall, not 44.
`DEAL_BUTTON_CLASSES` now uses `text-xs sm:text-sm` and `text-center`, as the bundle card's button
does (#1831). It is deliberately not `whitespace-nowrap`, so a long staff label still wraps
rather than being clipped.

## Decisions taken during the build

- **Shared triggers module** rather than a third copy of the product card's classes. Bundles were
  refactored onto it in the same change, so bundles and deals cannot drift. `ProductCard` was left
  alone: R8 says product cards are unchanged, and its triggers also prefetch, which a deal or bundle
  has no use for.
- **The panel's eye button sits outside the `<h2>`,** in a flex row with it. The heading names the
  panel dialog (`aria-labelledby`), and an eye button inside it would have made the panel's name
  "Title Quick view Title" for a deal without a picture.
- **The panel's title is a `<button>`, not a link,** because the panel already has the deal's link
  (the button). The card's title is a link (R4c), as on product and bundle cards.
- **The deal button gains the arrow icon everywhere,** keeping the old card's "→" for the panel too.
- **Ending Soon row cards are narrower:** the bundle row's `w-40 / sm:w-44 / lg:w-52` instead of the
  old `w-64 / sm:w-72`, to match bundle cards (R5). They are now product-card sized.

## Deviations from the spec

- **The bundle card's name link now has `prefetch={false}`,** because `QuickViewTitleLink` sets it
  for both callers. Before, it used Next's default prefetch. Behaviour on click is unchanged; only
  background prefetch of `/bundles/<slug>` stops. The #1897 tests pass. If validation thinks this
  matters, the prop can be made optional.
- None other.

## Known-shaky areas

- **Nothing has been seen in a browser.** Validation R2-R7 need `npm run preview` with live website
  promotions on dev. Dev had **0 live promotions** at the pre-production review, so validation must
  create them (one with a picture, one without, one coded deal ending within 14 days), then
  remove them.
- **Skew treatment on deal pictures:** `object-contain` inside `.skew-card-inner` is new. Products use
  `object-cover`. Check at 390 px and 1280 px that a letterboxed picture doesn't look odd against
  the skewed corners.
- **All deals at phone width:** it now follows the store's product density, so 2 columns on phones.
  It was 1 column. Check that the two-line title and summary and the full-width button fit at
  160 px card width, the #1831 lesson.
- **Ending Soon row:** the cards are smaller. Check the urgency badge and the custom badge fit.
- **Panel and drawer stacking:** the drawer (`z-50`) over the open panel (`z-30`), and focus
  returning to the panel's trigger after closing. This is unit-tested, not seen in a browser.
- **The app build** (`npm run build` with the iOS 15.4 postbuild) and the `kms/site-internal` build
  have **not** run on this branch yet.
