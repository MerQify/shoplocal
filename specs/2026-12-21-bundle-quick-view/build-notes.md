# Value Bundles: Quick View (build notes)

Issue `#1897`. Built in the worktree `E:\GitRepositories\shoplocal-wt-1889`, branch
`feature/1897-bundle-quick-view`, on `origin/staging` `01e57713`. The branch also carries the
post-ship docs for `#1896` (`09cc95dc`, `8122dfe8`), per the carry-forward rule. Build commit
`5f361fea`.

## What changed and why

- `components/product/quick-view-context.tsx`: `BundleQuickViewData`, `activeBundle` and
  `openBundleQuickView` (R1). Opening a bundle clears `activeSlug` and `initialProduct`.
  `openQuickView` and `closeQuickView` clear `activeBundle`. The default value has `activeBundle:
  null` and a no-op opener.
- `components/product/QuickViewDrawer.tsx` (R2): the body is `activeBundle ? <BundleQuickViewContent>
  : <the old product body>`. The shell (overlay, header, close button, Escape, focus trap, focus
  return, route-change close) is untouched. The product body was wrapped in a fragment and
  re-indented by Prettier, so `git diff` is large; `git diff -w` shows a few lines. No fetch in
  bundle mode is structural: the fetch effect returns early when `activeSlug` is null, and
  `openBundleQuickView` sets it to null.
- `components/bundle/BundleQuickViewContent.tsx` (R3, client): image (`ImageWithFallback`, 4:3 box,
  package placeholder), `<h3>` name, tagline, an item list labelled "In this offer", total, struck
  regular price and "Save £X" when there is a saving, the `addBundleToCart` form with a hidden
  `bundleId`, and "View full details" to `/bundles/<slug>`.
- `lib/bundle-pricing.ts`: `bundleAddLabel(savingPence, unitCount)`, used by both the card and the
  drawer (R3.5).
- `components/bundle/BundleQuickViewTrigger.tsx` (R4, client): `BundleQuickViewButtons` (the desktop
  hover overlay and the mobile eye button, classes copied from `ProductCard`) and
  `BundleQuickViewNameLink`.
- `components/bundle/BundleCard.tsx` (R5): still a server component. It builds `imageUrl` once
  (also used by its own image) and a `BundleQuickViewData` only when `slug && linkToPage`. It places
  the buttons in the image box and renders the name through the link; otherwise it renders a plain
  name as before. The button label now comes from `bundleAddLabel`.
- `tests/bundle-quick-view.test.tsx` (R7): 10 tests covering:
  - the label;
  - the context, both directions plus close;
  - the drawer with and without a saving, with a `fetch` spy and Escape;
  - the card triggers, including a Ctrl-click not being intercepted;
  - `linkToPage={false}`.
- Docs (R8):
  - `docs/shopper-help/shopping-guide.md` 1.18.0 gains a Quick View bullet.
  - `docs/staff-playbook/staff-tabs-guide.md` 2.36.0 gains "How shoppers see a bundle" in the Bundles section.
  - `specs/design-system.md` 1.31.0 lists the new `bundle-quick-view` tap surface, and `tests/tap-targets.test.ts` registers it.
- `CHANGELOG.md` `[Unreleased]` entry (R9).

## Decisions taken during the build

- **One file, two exports, for R4.** The image-box buttons and the name sit in different parts of
  the card, so `BundleQuickViewTrigger.tsx` exports `BundleQuickViewButtons` and
  `BundleQuickViewNameLink` rather than one component rendering all three.
- **`bundleAddLabel` lives in `lib/bundle-pricing.ts`.** That module is pure and already imported by
  both sides. The unit count (sum of available quantities) is still computed in each component, as
  the card did.
- **Prefetch handlers are not copied.** The product triggers prefetch on hover or touch. A bundle has
  nothing to fetch, so the bundle triggers have no `onPointerEnter`/`onFocus`/`onTouchStart`.
- **Drawer copy is neutral:** "In this offer" (list label), "View full details". No vendor or grocery
  wording.
- **A new tap-surface hook, `bundle-quick-view`,** on the drawer's add button. It is registered in
  `tests/tap-targets.test.ts` and the design system so `scripts/verify-mobile-layout.ts` can find it.
  The spec didn't ask for a hook; this follows the existing rule that 44px controls carry one.
- **Test capture via `useEffect`.** The `react-hooks/globals` lint rule refuses assigning a module
  variable during render, so the `Capture` helper hands the context value out in an effect.

## Deviations from the spec

- **Alt-click is also not intercepted** on the name link. R4 (c) lists Ctrl/Cmd/Shift/middle; Alt
  is a browser "download link" modifier, so leaving it alone is the same intent. The check is
  `event.button !== 0 || metaKey || ctrlKey || shiftKey || altKey`.
- **The shopper guide promises only middle-click** for opening a page in a new tab, not Ctrl-click.
  The product card's name link cancels Ctrl/Cmd-click (its code contradicts its own `#955`
  comment), so promising Ctrl-click for "products and bundles" would be false for products. Tracked
  as `#1900` (Backlog, P10). Not fixed here: R6 says product Quick View is unchanged.

## Known-shaky areas

- **Nothing has been seen in a browser yet.** Check these on a phone width and on desktop:
  - the hover overlay over a bundle's photo;
  - the eye button against the bottom-right saving badge (top-right vs bottom-right, so they should not meet);
  - the drawer's bundle layout.

  Bundle rows are on `/categories` and `/bundles`.
- **The R6 claim rests on the existing tests passing.** `tests/quick-view.test.tsx` passed unedited
  at build time, but the full suite (`--maxWorkers=4`), `npm run build` with its iOS 15.4 postbuild,
  and the `kms/site-internal` build have **not** been run yet.
- **Server → client props.** `BundleCard` passes `items`, including the `tier` objects, to client
  components. That is plain data and serialisable, but it is now in the RSC payload once per card.
  Worth a glance at `/categories` page weight if bundle rows are long.
- **Drawer focus order in bundle mode:** first focusable is Close, then the add button, then the
  link. Escape and the trap are shared code, tested only for Escape.
- **`/account/favourites`** renders `BundleCard` (per R5) but was not exercised; confirm the
  triggers appear there and work signed in.
