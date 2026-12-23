# Consistent shopper cards (requirements)

Issue `#1904`.

## Quick View deal mode

R1. `components/product/quick-view-context.tsx` exports `DealQuickViewData`:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | |
| `headline` | `string` | |
| `subtitle` | `string \| null` | |
| `badgeText` | `string \| null` | |
| `urgency` | `UrgencyTier \| null` | |
| `ctaLabel` | `string` | |
| `href` | `string` | |
| `imageUrl` | `string \| null` | |
| `altText` | `string \| null` | |
| `endsLabel` | `string` | `""` when there is no end date |
| `addMoreLabel` | `string \| null` | |
| `excludesOffers` | `boolean` | |

The context value gains `activeDeal: DealQuickViewData | null` and `openDealQuickView(deal)`.

| Call | Effect |
| --- | --- |
| `openDealQuickView` | Sets `activeDeal`, clears `activeSlug`, `initialProduct` and `activeBundle`, and opens the drawer. |
| `openQuickView` | Clears `activeDeal`, and `openBundleQuickView` clears it too. |
| `openBundleQuickView` | Also clears `activeDeal`. |
| `closeQuickView` | Clears `activeDeal`. |

The default context value has a no-op `openDealQuickView` and `activeDeal: null`. Every existing
member keeps its type and behaviour.

R2. `QuickViewDrawer` keeps its shell unchanged:
- the header, Close, Escape;
- the focus trap, focus moving in and back;
- closing on route change.

Its body becomes, in this order of precedence:

| Condition | Body |
| --- | --- |
| `activeDeal` is set | `<DealQuickViewContent deal={activeDeal} />` |
| `activeBundle` is set | the #1897 bundle body |
| otherwise | the product body |

In deal mode it makes no `fetch`.

R3. `components/promotions/DealQuickViewContent.tsx` (client) renders, in this order:

1. The picture in a 4:3 box with `object-contain` on `bg-surface-muted`, or the `ticket-percent`
   medallion when `imageUrl` is null.
2. The badge row: `UrgencyBadge` when `urgency` is set, then `badgeText`.
3. The headline in an `<h3>`.
4. The **full** subtitle, not clamped.
5. The end date (clock icon and `endsLabel`) when it is not empty.
6. `addMoreLabel` when set.
7. `EXCLUDES_OFFERS_NOTE` when `excludesOffers` is true.
8. A link to `href`, labelled `ctaLabel`, styled with the shared deal button classes (R6).

The copy is vendor-neutral.

## Deal card

R4. `components/promotions/DealCard.tsx` (client) renders, for a `DealCard` or `WidgetPromotion`:

- **Wrapper:** a `.skew-card-wrap` element (`<li>` when the `as` prop is `"li"`, otherwise `<div>`),
  holding `<Card variant="product">`. It no longer renders its own `<article>` card classes.
- **Picture box:** the product card's
  `relative aspect-4/3 w-full shrink-0 overflow-hidden bg-surface-muted` box with a `skew-card-inner`
  child. Inside is the picture with `object-contain` (never `object-cover`), or the `ticket-percent`
  medallion when there is no picture. The box is rendered for every deal.
- **Quick View triggers** in the picture box, the same as `ProductCard` and `BundleCard`:
  - (a) the desktop hover overlay "Quick View" button with the eye icon, `hidden sm:flex`;
  - (b) the `sm:hidden` 44px (`size-tap`) eye button with `aria-label` `Quick view <headline>`.

  Both call `openDealQuickView`.
- **Body** (`skew-card-inner`, `p-3.5`, the product card's spacing), in order:
  - the badge row (urgency and `badgeText`);
  - (c) the headline as a link to `href` with `line-clamp-2`. A plain left click calls
    `preventDefault()` and opens the deal Quick View; a modified or middle click is not intercepted;
  - the subtitle with `line-clamp-2`;
  - the end date when not empty;
  - the button (R6) as the last element, full width, at the bottom (`mt-auto`).
- **Moved to Quick View:** the card no longer shows `addMoreLabel` or the terms note.

R5. Callers:

| Caller | Change |
| --- | --- |
| `AllDealsSection` | Renders its cards through `<ProductGrid as="ul" density={…}>`. It takes a required `density: ProductGridDensity` prop, passed by `app/(storefront)/categories/page.tsx` from the store's profile, as product listings get it. |
| `EndingSoonRow` | Keeps `HorizontalScroller` with the same item width `BundleRow` uses for its cards. |

## Buttons

R6. `lib/deal-button.ts` exports `DEAL_BUTTON_CLASSES`. It is the product card's add-control look:
- full width;
- `min-h-tap` below `lg`;
- `rounded-xl bg-action`, white bold text, `hover:bg-action-hover`;
- the focus ring.

The deal card, `DealQuickViewContent` and the Ending Soon panel's link all use it. The label is
always the promotion's `ctaLabel`.

## Ending Soon panel

R7. In `PromotionWidget`, the shown deal:
- gains an eye button shown at every width (no `sm:hidden`: the panel has no hover overlay). It is 44px, sits in the picture's corner when there is a
  picture or beside the title otherwise, has `aria-label` `Quick view <headline>`, and calls
  `openDealQuickView`;
- its headline becomes a button that opens the same Quick View.

The panel's link uses `DEAL_BUTTON_CLASSES`. These stay unchanged:
- "Hide this deal", swipe, Previous/Next;
- Escape closing the panel;
- the panel's focus handling.

Pressing Escape while the Quick View drawer is open closes the drawer only. The panel stays open,
because the drawer is outside the panel's element. A test asserts this.

## Unchanged

R8. Product and bundle Quick View and cards are unchanged. The existing tests for `ProductCard`,
`BundleCard`, `QuickViewDrawer`, the bundle Quick View and `PromotionWidget` pass. Edits are limited
to fixtures and selectors that the new markup changes, and none removes an assertion about
behaviour.

## Tests, docs, gates

R9. New tests:
- **Context:** deal, bundle and product modes clear each other.
- **Drawer, deal mode:**
  - it renders R3's content with and without a picture, and with and without an end date, "Add
    £X more" and the terms note;
  - it makes no `fetch`;
  - Escape closes it.
- **`DealCard`:**
  - it uses `Card variant="product"`;
  - the 4:3 box with `object-contain` and the medallion fallback;
  - the eye button `[aria-label="Quick view <headline>"]` and the "Quick View" button both open the
    deal;
  - the title link keeps `href`, and a Ctrl-click is not intercepted;
  - `line-clamp-2` on the title and subtitle;
  - no terms note or "Add £X more" on the card;
  - the button carries `DEAL_BUTTON_CLASSES` and the staff label.
- **`PromotionWidget`:**
  - the eye button and the title open the deal Quick View;
  - Escape while the drawer is open leaves the panel open.

R10. Docs:
- `docs/shopper-help/shopping-guide.md` says deals open in Quick View like products and bundles.
- `docs/staff-playbook/staff-tabs-guide.md`'s Ending Soon / promotions section says what a deal card
  shows and that the rest is in Quick View.
- `specs/design-system.md` records the rule: every shopper detail card uses
  `Card variant="product"`, a 4:3 picture box and the three Quick View triggers, with deals fitted.

Each of these docs gets a version bump. `kms:validate` exits 0, and the `kms/site-internal` build
passes.

R11. `CHANGELOG.md` has an `[Unreleased]` entry naming `#1904`.

R12. These all pass:
- `lint`, `typecheck`, `format:check`;
- `npx vitest run --maxWorkers=4`;
- `npm run build`, with the iOS 15.4 postbuild.

There is no `prisma/` or `wrangler` change.
