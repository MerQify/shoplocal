# Value Bundles: Quick View (requirements)

Issue: `#1897`.

## Context

R1. `components/product/quick-view-context.tsx` exports `BundleQuickViewData`:

| Field | Type |
| --- | --- |
| `id` | `string` |
| `slug` | `string` |
| `name` | `string` |
| `tagline` | `string \| null` |
| `imageUrl` | `string \| null` |
| `altText` | `string \| null` |
| `items` | `BundleItemInput[]` |

The context value gains:
- `activeBundle: BundleQuickViewData | null`;
- `openBundleQuickView(bundle)`.

`openBundleQuickView` sets `activeBundle`, clears `activeSlug` and `initialProduct`, and opens the
drawer. `openQuickView` clears `activeBundle`, and `closeQuickView` clears it too. The default
context value has a no-op `openBundleQuickView` and `activeBundle: null`. Existing members keep their
types and behaviour.

## Drawer

R2. `QuickViewDrawer` renders its existing shell unchanged:
- the overlay and backdrop;
- the "Quick View" header;
- "Close Quick View";
- Escape, the focus trap, focus moving in and back, and closing on route change.

The body depends on the mode:

| Condition | Body |
| --- | --- |
| `activeBundle` is set | `<BundleQuickViewContent bundle={activeBundle} />` |
| otherwise | today's product body, unchanged |

In bundle mode the drawer makes no `fetch` call. Both modes share the drawer's `titleId`, so its
heading labels the dialog.

R3. `components/bundle/BundleQuickViewContent.tsx` (client) renders, in this order:

1. **The image** (`ImageWithFallback`, the same box as the product body), or the bundle placeholder.
2. **The name** in an `<h3>`, then the tagline.
3. **The item list:** `availableBundleItems(items)`, each "**N ×** name".
4. **The prices:**
   - the total, from `bundleTotalPence`;
   - the struck-through regular price, from `bundleRegularPence`, when there is a saving;
   - "Save £X", from `bundleSavingPence`, when there is a saving.
5. **A form** posting to `addBundleToCart`, with a hidden `bundleId`. Its submit button reads "Buy this
   offer" when there is a saving, otherwise `Add all N to basket`, where N is the unit count, as on
   the card. The label comes from a function shared with `BundleCard`
   (`bundleAddLabel(savingPence, unitCount)`), so the two can't drift.
6. **A link**, "View full details", to `/bundles/<slug>`.

All price figures come from `lib/bundle-pricing.ts`, the same functions the card uses. The copy is
vendor-neutral.

## Card triggers

R4. `components/bundle/BundleQuickViewTrigger.tsx` (client) renders the product card's three triggers
for a bundle, with the same classes and hit areas as `ProductCard`:

- **(a)** the desktop hover overlay button, "Quick View" with the eye icon. It is hidden below `sm`
  and revealed on group hover and focus-within;
- **(b)** the mobile eye button. It is `sm:hidden`, has a 44 px (`size-tap`) hit area and the
  `aria-label` `Quick view <name>`;
- **(c)** the name link. Its `href` is `/bundles/<slug>`, so new-tab and no-JavaScript still work.
  A plain click calls `preventDefault()` and opens the bundle Quick View. A modified click
  (Ctrl/Cmd/Shift/middle) is not intercepted.

R5. `BundleCard` stays a server component, and its add-to-basket form stays as it is.

| Condition | Card behaviour |
| --- | --- |
| `slug` set and `linkToPage` true | Places the R4 (a) and (b) triggers in its image box and renders the name through R4 (c). It builds `imageUrl` from `cdnBaseUrl` and `imageKey`, as its own image does. |
| `linkToPage` false (the bundle's own page) | No Quick View triggers, and a plain-text name, as now. |

This covers every `BundleCard` caller: `BundleRow` on `/categories`, `/bundles`, and
`/account/favourites`.

R6. Product Quick View is unchanged. The existing Quick View and `ProductCard` tests pass without
edits to their assertions.

## Tests, docs, gates

R7. New tests:

- **The context:** opening a bundle clears the product, and the reverse.
- **The drawer in bundle mode:**
  - it renders R3's content for a bundle with a saving and for one without;
  - it makes no `fetch` (spy);
  - Escape closes it.
- **`BundleCard`:**
  - with `linkToPage` it renders `[aria-label="Quick view <name>"]` and a "Quick View" button;
  - the name link keeps `href="/bundles/<slug>"`;
  - with `linkToPage={false}` there are no triggers.
- **`bundleAddLabel`:** both branches.

R8. Docs:

- `docs/shopper-help/shopping-guide.md` says bundles open in Quick View like products.
- `docs/staff-playbook/staff-tabs-guide.md`'s bundles section says so too, and its version is bumped.
- `kms:validate` exits 0, and the `kms/site-internal` build passes.

R9. `CHANGELOG.md` has an `[Unreleased]` entry naming `#1897`.

R10. `lint`, `typecheck`, `format:check`, `npx vitest run --maxWorkers=4` and `npm run build` (with
the iOS 15.4 postbuild) pass. There is no `prisma/` or `wrangler` change.
