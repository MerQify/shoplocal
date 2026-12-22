# Value Bundles: Quick View (validation)

UI change. Verify it in a browser on `npm run preview` (bundles read the database), at 390 px and
1440 px, and compare side by side with a product card's Quick View.

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1 | Unit | Context test: `openBundleQuickView` then `openQuickView` leaves `activeBundle` null, and the reverse leaves `activeSlug` null. |
| R2 | Unit + browser | Drawer test, bundle mode: no `fetch` call (spy), and Escape closes it. On preview, open a bundle's Quick View: the same header and close button as a product's. Tab stays inside the drawer. Closing it returns focus to the trigger. |
| R3 | Unit + browser | The drawer shows the items, total, struck-through price and "Save £X" for a bundle with a saving, and "Add all N to basket" for one without. Its figures equal the card's. Pressing the button adds the bundle: the basket count rises by the bundle's units. "View full details" opens `/bundles/<slug>`. |
| R4, R5 | Unit + browser | At 1440 px, hovering a bundle card shows "Quick View", as on a product card. At 390 px, the eye icon shows top-right, as on a product card. A name click opens the drawer. A Ctrl/Cmd-click opens `/bundles/<slug>` in a new tab. On `/bundles/<slug>` there are no triggers. Check `/categories`, `/bundles` and `/account/favourites`. |
| R6 | Gates | The existing Quick View and ProductCard test files pass with no assertion changes: `git diff origin/staging -- tests/` shows additions only for them. Product Quick View on preview behaves as before. |
| R7 | Unit | The new tests pass. |
| R8 | Read + build | Both guides carry the sentence. The staff guide's version is bumped. `kms:validate` exits 0. The `kms/site-internal` build passes. |
| R9 | Read | `git diff origin/staging -- CHANGELOG.md` shows the entry. |
| R10 | Gates | Every command exits 0. There are no `prisma/` or `wrangler` paths in `git diff --name-only origin/staging`. |

## Staging checks

### SC-1: Bundle Quick View on staging

- **Covers:** #1897
- **Prerequisites:** a store with at least one active bundle with a saving (Aheed staging), and a
  phone.
- **Automated tests:** the R7 tests.

1. On `/categories`, at desktop width, hover a Value Bundle and press "Quick View".
   *Expected:* the drawer opens with the bundle's items, price and saving.
2. Press "Buy this offer".
   *Expected:* the basket count rises by the bundle's units.
3. On a phone, tap the eye icon on a bundle card.
   *Expected:* the same drawer opens.
4. Tap the bundle name.
   *Expected:* the same drawer opens. "View full details" opens the bundle page.
5. Remove the test basket lines afterwards.
   *Expected:* the basket is back to its count before step 2.

## Results

### Run 1: 22 Dec 2026, PASS (not independent)

Run in the same session that built the slice, on Opus 5.5, under the owner's rule for validating
in-session below 60% context. It is not an independent check. Branch `feature/1897-bundle-quick-view` at
`b1126f08`, worktree `shoplocal-wt-1889`.

**Gates (R10):**
- lint, `format:check` and `tsc --noEmit`: 0.
- `npx vitest run --maxWorkers=4`: 566 files / 7992 tests passed, 1 skipped.
- `npm run build`: 0. The postbuild reported 194 client files parsing on iOS 15.4.
- `kms:validate`, `kms:check-generated`, `kms:assemble:internal` and the `kms/site-internal` build: 0.
- `git diff --name-only origin/staging`: no `prisma/` or `wrangler` paths.

**Browser, on `npm run preview` against the dev database:**
- **Test data:** every dev bundle had only inactive or zero-stock items, so none rendered. Two active
  products (Sourdough Loaf, Coconut Milk) were stocked to 20 for the run. They were restored to
  0 / UNKNOWN afterwards and the test basket line was removed.
- **Desktop window, 1280 px wide:**

| Req | Result |
| --- | --- |
| R1 | PASS. Context tests pass both ways and on close. |
| R2 | PASS. On preview: the same "Quick View" header and Close; the dialog is labelled "Quick View"; focus starts on Close; Tab ×4 stays inside; Escape closes it and focus returns to the card's Quick View button. No `quick-view` request in `performance` resource entries (0). Unit test: `fetch` spy not called. |
| R3 | PASS. Breakfast Basics: "1 × Sourdough Loaf", total £3.20 (the card also shows £3.20), "Add all 1 to basket", button 44 px. "View full details" points at `/bundles/breakfast-basics`. Pressing the button took the basket from empty to "1 items" and went to `/cart`, as the card's form already does. The saving case (struck price, "Save £X", "Buy this offer") is covered by unit tests only: no dev bundle has a multi-buy tier. |
| R4, R5 | PASS. At 1280 px, hover shows "Quick View" and a click opens the drawer. A plain name click opens the drawer and the URL is unchanged. A real Ctrl-click opened `/bundles/breakfast-basics` in a new tab and the drawer stayed closed. At 390 px (`verify-mobile-layout.ts`) the eye button is 46×44 at the image box's top-right, the desktop button is not displayed, and scroll width is 390. `/bundles/breakfast-basics`: no Quick View triggers and a plain-text name. Triggers render on `/categories`, `/bundles` and `/whatsapp-offers`. |
| R6 | PASS. `git diff origin/staging -- tests/` adds `tests/bundle-quick-view.test.tsx` and two lines to `tests/tap-targets.test.ts`; no existing assertion changed. On preview, a product's Quick View (MORINGA) still fetches once and shows its reviews. |
| R7 | PASS. 10 new tests. |
| R8 | PASS. Shopper guide 1.18.0 and staff guide 2.36.0 carry the text; the docs site builds. |
| R9 | PASS. The `[Unreleased]` entry names `#1897`. |
| R10 | PASS, as above. |

**Spec notes (no fix needed):**
- **`/account/favourites`:** R5 and its validation row name it as a `BundleCard` caller. It isn't one: the page only mentions
  `BundleCard` in a comment.
- **`/whatsapp-offers`:** renders `BundleRow`, so bundles there get the triggers too. R5 doesn't list it.

**Not verified:**
- a real phone (touch, rather than the emulated 390 px);
- the saving case in a browser;
- SC-1 on staging, which runs after the merge.
