# Staff products: image quick review, bulk price rules, confirm before apply (build notes)

Built in the worktree `E:\GitRepositories\aheed-wt-1786` on branch
`feature/1786-staff-image-review-bulk-price`. The worktree uses a `node_modules` junction to the
main checkout; there is no schema change, so no `prisma generate` was needed. Validated in-session
(not independent).

## What changed and why

- `lib/bulk-price.ts` holds the pure rule maths, parsing and labels, so the preview, the write and
  the tests compute the same number.
  - A percentage is held as tenths (10% = 100). `current × (1000 ± p)` is then an exact integer,
    and a single half-up division gives the pence, with no float rounding.
- `lib/repositories/products.ts`:
  - `adminProductFilterWhere` is now shared by `listProductsForAdminPage` and the FILTERED preview,
    so "all items matching the current filters" can never drift from what the list shows.
  - `needs: "review"` maps to `imageNeedsReview: true`.
  - `previewBulkPriceChange` reads only. It counts first and refuses over 2,000 without reading
    rows, and builds R12a's warnings from `originalPrice`, an active `priceTier`, active in-date
    promotions (`productId`) and active bundles.
  - `bulkSetProductPrices` runs one WebSocket interactive transaction. It re-reads every row,
    refuses the whole apply if any `basePrice` differs from the previewed value or any id is
    missing, and recomputes `unitPricePencePerBaseUnit`. It clears `originalPrice` unless the new
    price stays below it, and adds `basePrice` to `manuallyEditedFields`.
  - The staff list rows now carry `primaryImage` (id, key, alt, source).
- `features/admin/bulk-price.ts` has the two STAFF/ADMIN actions.
  - For the FILTERED scope, the page's own filter query string is re-parsed with
    `parseStaffProductsQuery` against this vendor's categories and brands. No client id list is
    trusted for that scope.
- UI:
  - `ProductImageQuickView` (the thumbnail and its dialog). It reuses `ProductLibraryPicker`,
    `assignLibraryAsset`, `approveProductImage`, `approveLibraryAction` and
    `generateAiImageAction`.
  - `BulkConfirmDialog`, a generic confirm with a 50-row cap.
  - `BulkPricePanel`, the rule form, then preview, then apply.
  - `BulkPriceLauncher`, the toolbar button, which works without a selection.
  - In `StickyBulkActionBar`, a `guardSubmit` wrapper intercepts the quantity, low-stock and labels
    form submits, shows the dialog, and on Apply re-submits the same form with `requestSubmit()`,
    so the existing server actions are untouched (R18).

## Decisions taken during the build

- **The thumbnail sits in its own "Photo" column**, replacing the old two-letter initials tile in
  the Product cell. R1 asks for a matching header column.
- **A toolbar "Change prices" button as well as the bar's "Change price".** The sticky bar only
  appears once something is selected, and R11's "all matching filters" scope must be reachable
  with no selection. The launcher reads ticked rows when it opens.
- **The backdrop does not close a dialog.** jsx-a11y refuses click handlers on a static backdrop.
  Escape and the Close/Cancel buttons close every dialog, the same as the existing #1211 preview
  modal.
- **The gallery picker is `ProductLibraryPicker` as it stands**, including its "add as additional
  image" mode. R5 names mode `primary`, which is its default.
- **After an approve, the list refreshes with `router.refresh()`**, so the status column's "Image
  Review" badge clears too. That is a server refresh, not a full page reload.
- **Applying a rule that leaves an item's price unchanged** (for example SET to the same price)
  counts as updated and writes nothing.

## Deviations from the spec

None.

## Known-shaky areas

- **The R13 stale guard is tested with a fake transaction only.** Validation needs a staging run:
  change one product's price between Preview and Apply, and confirm nothing is written.
- **The 2,000-item apply is one transaction** of up to 2,000 single-row updates, with a 120 s
  timeout. It has not been measured against Neon. A cold compute with a large filter is the case to
  try on staging.
- **"Use this image" depends on the hub accepting approve-then-assign** straight after an AI
  import. It is exercised only through mocks here.
- **The FILTERED scope parses the filter string server-side**, but the page's `page` and `perPage`
  are deliberately ignored. Check on staging that a filtered preview's count equals the list's
  "Showing … of N".
