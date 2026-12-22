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

Not yet run.
