# Consistent shopper cards (validation)

UI change. Verify on `npm run preview` (deals read the database) at 390 px and 1280 px, with a
product card, a bundle card and a deal card side by side. The dev database needs at least two live
website promotions: one with a picture and one without, one with a code ending within 14 days. A
guarded script sets them up and restores them afterwards.

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1 | Unit | The context test passes: each of `openDealQuickView`, `openBundleQuickView` and `openQuickView` clears the other two modes, and `closeQuickView` clears the deal. |
| R2 | Unit + E2E | The drawer deal-mode test passes, with no `fetch` (spy) and Escape closing it. On preview, a deal's Quick View has the same header and Close as a product's. Tab stays inside, and closing returns focus to the trigger. No `quick-view` request appears in `performance` entries. |
| R3 | Unit + E2E | The drawer shows the full summary (not clamped), the end date, the terms note and the staff-worded button, linking to the promotion. On preview, the figures match the card. |
| R4 | Unit + E2E | The `DealCard` tests pass. At 1280 px, hovering a deal card shows "Quick View", exactly as on a product card. At 390 px, the eye button is in the picture box's top-right corner at 44×44 (`verify-mobile-layout.ts --measure`). A plain title click opens the drawer; a Ctrl-click opens `href` in a new tab. The picture is fitted, not cropped (`object-contain` in the computed style). A deal without a picture shows the medallion in the same box. |
| R5 | Read + E2E | `AllDealsSection` renders `data-product-grid` with the store's density: the same column count as a product grid at 390 px and 1280 px. The Ending Soon row's item width equals the bundle row's. |
| R6 | Read + E2E | `grep -rn "DEAL_BUTTON_CLASSES" components` shows the card, the drawer content and the panel. On preview, the three buttons have the same computed height and background, and each label is its promotion's `ctaLabel`. |
| R7 | Unit + E2E | The panel tests pass. On preview, the eye button and the title in the open panel open the deal Quick View over the panel. Escape closes the drawer and the panel stays open. "Hide this deal" and Previous/Next still work. |
| R8 | Gates | `git diff origin/staging -- tests/` changes no behaviour assertion in the existing product, bundle, Quick View or panel tests (read the diff). On preview, product and bundle Quick View behave as before. |
| R9 | Unit | The new tests pass. |
| R10 | Read + build | All three docs carry the text and a bumped version. `kms:validate` exits 0, and the `kms/site-internal` build passes. |
| R11 | Read | `git diff origin/staging -- CHANGELOG.md` shows the entry. |
| R12 | Gates | Every command exits 0. `git diff --name-only origin/staging` has no `prisma/` or `wrangler` path. |

## Staging checks

### SC-1: Deal cards and Quick View on staging

- **Covers:** #1904
- **Prerequisites:**
  - AFC staging (`staging.aheedfoodcentre.co.uk`), which has live website deals;
  - a computer and a phone.
- **Automated tests:** the R9 tests.

1. On `/categories` on a computer, look at **All deals** next to a product row.
   *Expected:* deal cards have the same shape, picture box and button position as product cards,
   and no picture is cut off.
2. Point at a deal's picture and press **Quick View**.
   *Expected:* the same side panel as a product's Quick View opens, showing the deal's full
   description, end date (if any), terms and its button.
3. On a phone, tap the eye button on a deal card, then tap a deal's title.
   *Expected:* the same panel opens both times.
4. Open the **Ending Soon** tab, then tap the deal's eye button.
   *Expected:* the deal's Quick View opens. Press **×** and the Ending Soon panel is still open.
5. In Quick View, press the deal's button.
   *Expected:* it goes where the deal's button always went (for example, the department or the
   bundle).

## Results

### Run 1: 22 Dec 2026, FAIL (R4/R6), then fixed

**Context:** the same session that wrote the spec and the build, on Opus 5.5, under the owner's rule
for validating in-session. **Not independent.**

**Failure:** `verify-mobile-layout.ts` at **360 px** measured the All deals card's button at
105×**56** px. "Shop Now →" in `text-sm` wrapped in a 105px card body, so the button was not the
same 44px control as at 390 px.

**Fix:** `8e52fced`. `DEAL_BUTTON_CLASSES` is `text-xs sm:text-sm text-center`, as the bundle
card's button (#1831). It deliberately still wraps, so a long label is never clipped. This is a
correction to the artifact, not to the spec.

### Run 2: 22 Dec 2026, PASS (not independent), branch at `8e52fced`

**Gates:**
- lint, `tsc --noEmit`: 0.
- `format:check`: flagged only the untracked scratch script `scripts/_tmp-1904.ts`, since deleted;
  every committed file is clean.
- `vitest --maxWorkers=4`: 569 files / 8,040 tests passed, 2 skipped.
- `npm run build`: 0, and the iOS 15.4 postbuild passed (195 files).
- `kms:validate`, `kms:check-generated`, `kms:assemble:internal` and the `kms/site-internal`
  build: 0.
- No `prisma/` or `wrangler` paths.

**Test data:** the dev database (`ep-withered-wildflower`) had no live promotions. A guarded scratch
script created three `[TEST 1904]` website promotions:
- one with a picture and a long headline and summary;
- one with no picture;
- one coded deal (temporary code `TEST1904`) ending in 3 days.

All three and the code were deleted afterwards (3 and 1).

**Browser:** Chrome at 1280 px, plus `verify-mobile-layout.ts` at 360, 390 and 768 px, on
`npm run preview`.

| Req | Result | Evidence |
| --- | --- | --- |
| R1 | PASS | The context test passes: each open clears the other modes, and close clears the deal. |
| R2 | PASS | The drawer tests pass. In Chrome, a deal's Quick View has the "Quick View" header and Close (dialog named "Quick View"), and focus starts on Close. Tab ×3 stayed inside. Escape closed it, and focus returned to the card's Quick View button. There were 0 `quick-view` requests. |
| R3 | PASS | The drawer showed the full headline and summary (no `line-clamp`), the fitted picture (`object-contain`), and the "Shop Now" button to `/categories`. For the coded deal it also showed "Hurry, Ends Soon!", the end time and "Excludes items already on offer and bundles.", none of which the card shows. |
| R4 | PASS | All deals had 3 cards in total, each `Card variant="product"` (the `.skew-card`) in `.skew-card-wrap`. Pictures are `object-contain`; the no-picture deal shows the medallion in the same box. The title has `line-clamp: 2`. Hovering showed "Quick View", which opened the drawer. A plain title click opened the drawer; a Ctrl-click was not prevented and opened a new tab. At 390 px the eye button is 46×44 in the picture box's top-right corner (left 146 + 46 = the box's right edge). At 768 px it is hidden and the hover button takes over. |
| R5 | PASS | All deals renders `data-product-grid` with the store's `COMPACT` density: 6 columns at 1280 px and 2 at 390 px, the same as a product grid. The Ending Soon card is 208px at 1280 px and 160px at 390 px, the bundle row's `lg:w-52` and `w-40`. |
| R6 | PASS (after fix) | `DEAL_BUTTON_CLASSES` is used by the card, the drawer and the panel. Buttons are 36px at 1280 px (the `lg:min-h-0` of the product control), 44px at 360, 390 and 768 px, all the action colour. Each label is its promotion's own: "Shop Now" or "Shop Deal". |
| R7 | PASS | The panel's eye button is 44×44 and opens the deal's Quick View over the panel (drawer `z-index` 50). The panel title button opens it too. Escape closed the drawer and left the panel open. "Hide this deal" is still there. The panel's name, from `aria-labelledby`, is just the headline. |
| R8 | PASS | In `git diff origin/staging -- tests/`, `ending-soon-ui.test.tsx` gained the `density` prop and `getAllByRole("link")`, each still asserting the deal `href`; no behaviour assertion was removed. The #1897 bundle tests pass unchanged. A product's Quick View (MORINGA) still fetched once and showed reviews. Bundles could not be seen in a browser: every dev bundle is unavailable. |
| R9 | PASS | `tests/consistent-cards.test.tsx`: 7 tests pass. |
| R10 | PASS | Shopper guide 1.19.0, staff guide 2.37.0, and design system 1.32.0 ("Shopper detail cards"). `kms:validate` exits 0, and the docs site builds. |
| R11 | PASS | The `[Unreleased]` entry names `#1904`. |
| R12 | PASS | As above. |

**Not verified:**
- a real phone (widths were emulated);
- bundle cards beside deal cards in a browser (no available dev bundle);
- the More Deals carousel card (out of scope);
- SC-1 on staging.
