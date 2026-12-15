# A £0.00 price makes the product out of stock: validation

Tracking issue #1859.

- [x] R1:
  - `tests/zero-price-out-of-stock.test.ts` checks that prices of 0, 0.00 and 0.001 parse to
    Tracked with a count of 0, even when Infinite with a count of 12 was submitted.
  - `saveProduct` passes that to both `updateProductForVendor` and `createProductForVendor`.
- [x] R2: prices of 0.01 and 3.99 keep the submitted mode and count. A priced save returns no notice.
- [x] R3:
  - the action returns the notice;
  - the form shows it after "Product saved." (`tests/staff-products-save-fixes.test.tsx`).
- [x] R4: the price field's hint is rendered.
- [x] R5:
  - `isActive`, the low-stock threshold and the restock date are kept;
  - the existing catalogue-form and authorisation tests pass unmodified.
- [x] **Shown to fail against the old code:** with the three source files reverted, the 7 tests
  that depend on the fix fail.

## Result

Validated in the session that built it, so not independent.

## Staging check (after the staging merge)

On https://staging.aheedfoodcentre.co.uk/staff/products, as a store admin:

1. Open a product that has stock. Set **Price** to 0.00 and save.
2. **Expected:**
   - "Product saved. The price is £0.00, so this product is now out of stock…";
   - **Stock tracking** shows Tracked;
   - **Stock** shows 0.
3. Reload. **Expected:** the values persist, and the storefront page shows the product as out of
   stock.
4. Set a price and a stock count, then save. **Expected:** it is for sale again.

**Staging result (14 Dec 2026):** the owner checked on staging and reported "working well".

**Existing data (read-only counts, 14 Dec 2026):** AFC staging has 48 products at £0.00 and none is buyable. AFC production has 2, and neither is listed in the shop. No data change was needed.
