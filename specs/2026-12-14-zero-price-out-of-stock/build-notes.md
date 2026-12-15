# A £0.00 price makes the product out of stock: build notes

Issue #1859.

- **Worktree:** `E:\GitRepositories\shoplocal-wt-staff-products`. It is reused from #1857.
- **Branch:** `feature/zero-price-out-of-stock`, cut from `origin/staging` at `65703fc6`.
- **Session:** Claude Opus 5.5, the same session as #1857. The owner named the scope.

## What changed and why

- **`lib/catalogue-form.ts`:**
  - `parseProductForm` stores `stockMode: "TRACKED"` and `quantity: 0` when `basePrice` is 0. A
    price that rounds to 0 pence, such as 0.001, counts as 0.
  - It lives in the parser because every staff form save, create or update, goes through it. The
    repository's existing inventory upsert and audit row then record the stock change.
  - `CatalogueFormState` gains `notice`.
- **`features/admin/catalogue.ts`:** `saveProduct` returns the out-of-stock notice for a £0.00 save.
- **`components/staff/ProductForm.tsx`:**
  - the notice follows "Product saved.";
  - the price field has a hint.
- **`docs/staff-playbook/staff-tabs-guide.md`** 2.29.0.

## Not changed

- **The import paths.** The stock import refuses a £0 row (`ZERO_PRICE`). The catalogue import puts
  it into `NEEDS_REVIEW`.
- **`isActive`.** The product stays listed, shown as out of stock.
- **The old stock count is not remembered.** Setting a price again does not restore the old count.
  This is by design: staff set the stock again themselves.
