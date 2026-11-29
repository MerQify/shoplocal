# Staff products: image quick review, bulk price rules, confirm before apply (requirements / acceptance criteria)

Closes #1786. `/staff/products` gains a thumbnail column and a one-product quick-view dialog to
approve an image or replace it from the gallery or AI. It also gains a "needs image review" filter
and bulk price rules for the selected items or for all items matching the filters. Every sticky-bar
change shows what it will do before it writes. The reasoning is in `plan.md`.

## Thumbnail and quick view

R1. Every row of the `/staff/products` table renders the product's primary image. Its `src` is
    `composePublicUrl(CDN_BASE_URL, storageKey)` and its `alt` is the product name, sized 48×48 CSS
    px. A product with no image renders a neutral placeholder with the text "No photo". The table
    header has a matching column.
R2. A product whose `imageNeedsReview` is true shows a "Needs review" marker on or next to its
    thumbnail.
R3. Clicking or tapping a thumbnail, or pressing Enter or Space on it (it is a `<button>`), opens a
    modal dialog (`role="dialog"`, `aria-modal="true"`, labelled by the product name). The dialog
    shows the image at up to 512 CSS px, the product name, the category, and the image's source
    label. Escape and a visible Close button close it, and focus returns to the thumbnail.
R4. When the product has an image with `imageNeedsReview = true`, the dialog shows **Approve image**.
    It calls `approveProductImage(productId)`. On success the "Needs review" marker disappears from
    the row without a full page reload. On failure the action's error text shows inside the dialog.
R5. The dialog's **Choose from gallery** search lists only `APPROVED` gallery assets matching a
    query. It is prefilled with the product name and shows thumbnails. Choosing one calls
    `assignToProductAction({ assetId, productId, mode: "primary" })`. A `needs_conversion` outcome
    completes through the same browser conversion and `finalizeProductAssignAction` path the image
    library page uses. On success the row's thumbnail shows the new image.
R6. The dialog's **Generate with AI** calls `generateAiImageAction` with the product's id and name,
    and shows the generated image as a preview. A budget refusal shows the action's refusal message
    and generates nothing.
    - For an ADMIN, a **Use this image** button approves the asset (`approveLibraryAction`) and then
      assigns it as primary (R5's path).
    - For a STAFF user, the dialog instead shows "Saved to the gallery for an admin to approve" and
      offers no Use button.
R7. The quick view's actions are refused server-side for a user without the STAFF or ADMIN vendor
    role. Each reused action already calls `requireVendorRole`, and no new action skips it.

## Filter

R8. `NEEDS_FILTERS` in `lib/staff-products-query.ts` includes `review` with the label "Image needs
    review". `/staff/products?needs=review` lists exactly the vendor's products with
    `imageNeedsReview = true`, combined with the other active filters.

## Bulk price

R9. `lib/bulk-price.ts` exports a pure `applyPriceRule(currentPence, rule)` with these modes, and
    unit tests cover each one:
    - `SET`: the new price is the given value.
    - `INCREASE_AMOUNT` / `DECREASE_AMOUNT`: plus or minus the given pence.
    - `INCREASE_PERCENT` / `DECREASE_PERCENT`: `current × (1 ± p/100)`, rounded half-up to a whole
      penny. For example, 249 +10% = 274 (273.9 → 274), and 250 −10% = 225.

    It returns `{ ok: true, newPence }`, or `{ ok: false, reason }` when the result is ≤ 0 or
    > 10,000,000.
R10. Rule input validation: a SET price or an amount must be £0.01–£100,000.00, at most 2 decimal
    places. A percentage must be 0.1–500, or 0.1–99.9 for a decrease, at most 1 decimal place. Out
    of range input shows an inline error and no preview is produced.
R11. The sticky bar has a **Change price** control with the R9 modes, a value field, and a scope
    choice: **Selected items (N)**, or **All items matching the current filters (N)**, which shows
    the server-counted total. "Selected" is disabled when nothing is selected. "All matching" is
    refused with the message "Narrow the filters to 2,000 items or fewer" when the count exceeds
    2,000.
R12. **Preview** writes nothing. It returns, from the database:
    - the item count;
    - per item: name, current price → new price;
    - an "offer ends" note where a was-price will be cleared (R15);
    - a "will be skipped" list with the reason for each item (R9's failure).

    "All matching" re-resolves the vendor's products on the server from the page's filter query,
    the same filter code the list uses. It never trusts a client-sent id list.
R12a. The preview warns (owner request at spec approval, 2026-11-29). It shows a warning count
    above the list, and each affected item carries a named warning for any of the following:
    - **Offer (was-price):** the item has an `originalPrice`. The warning reads "on offer, was £X",
      or "offer ends" when R15 will clear the was-price.
    - **Multibuy:** the item has an active `ProductPriceTier`. The warning shows its "N for £Y"
      text, and adds "no longer a saving" when the new price × `groupQuantity` ≤
      `groupPricePence`.
    - **Promotion:** the item is the `productId` of an active `Promotion` (`isActive` and, where
      set, `startsAt` ≤ now < `endsAt`). The warning names the promotion headline.
    - **Bundle:** the item is in an active `Bundle` (through `BundleItem`). The warning names the
      bundle.

    The warnings do not block Apply. The Apply button's label includes the warning count, for
    example "Apply to 40 items (6 with offers or promotions)".
R13. **Apply** sends the previewed product ids and each one's previewed current price. The
    repository function `bulkSetProductPrices(prismaWs, vendorId, rule, items)` runs in one
    interactive `$transaction` on the WebSocket client. It recomputes each new price from the
    database value. If any item's current price differs from its previewed value, or the item is
    no longer the vendor's, it writes nothing and returns "Prices changed since the preview —
    preview again".
R14. Each written item gets a new `basePrice`. `unitPricePencePerBaseUnit` is recomputed with
    `deriveUnitPricePenceForSort` from the new price and the item's net content, and `basePrice` is
    added to `manuallyEditedFields` with `isManuallyEdited = true` and `lastManualEditAt` set.
    Price tiers and promotions are not modified.
R15. If an item has an `originalPrice` and its new price is ≥ that value, `originalPrice` is set to
    null in the same write. Otherwise `originalPrice` is unchanged.
R16. The bulk price action requires `requireVendorRole("STAFF", "ADMIN")`, the same as
    `saveProduct`. It is exported from a `"use server"` module that exports only async functions.
    After a successful apply the products list, the affected product pages and the storefront
    paths are revalidated, and the bar shows "N prices updated, M skipped".

## Confirm before apply

R17. Each sticky-bar action opens a confirmation step before any server write:
    - **Quantity, low-stock level, labels and visibility:** a dialog (`BulkConfirmDialog`). It shows
      the action name, the number of items, and each item's name with its current → new value
      (labels show which flags turn on or off).
    - **Status and category:** keep their existing preview (#1211).
    - **Price:** the R12 preview.

    Lists of more than 50 items show the first 50 and "and N more". All N are still applied.
R18. Pressing **Cancel**, or closing the confirmation, writes nothing. The selection and the typed
    values stay as they were. Pressing **Apply** runs exactly the existing server action for that
    action, unchanged in behaviour, and its result message shows as before.

## Gates

R19. `tests/staff-nav-parity.test.ts`, `tests/page-container.test.ts`, `tests/icon-imports.test.ts`,
    `tests/repository-purity.test.ts` and `tests/repository-client-injection.test.ts` pass with no
    allowlist added.
R20. `docs/staff-playbook/staff-tabs-guide.md` and `docs/store-admin-guide/admin-tabs-guide.md`
    describe the thumbnail and quick view, the "Image needs review" filter, the bulk price rules
    (including the was-price and skipped-item behaviour), and the confirm step. Every capability
    sentence traces to a real control. The staff guide says "Use this image" is admin-only.
R21. `CHANGELOG.md` updated (Gate 4).
R22. `lint`, `typecheck`, `test`, `format:check` all remain green after this slice.
