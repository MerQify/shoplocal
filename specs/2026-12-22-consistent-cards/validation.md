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

Not yet run.
