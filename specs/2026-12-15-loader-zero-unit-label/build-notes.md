# Loaders never write a "£0.00" unit label: build notes

Issue #1836.

- **Worktree:** `E:\GitRepositories\shoplocal-wt-1836`. Its `node_modules` is a junction to the
  main clone, which is safe because there is no schema change. Remove the junction with `rmdir`
  before removing the worktree.
- **Branch:** `feature/1836-loader-zero-unit-label`, cut from `origin/staging` at `c30f0386`.
- **Session:** Claude Opus 5.5. The owner named the scope: "fix all the loose ends".

## What changed

- **`scripts/catalogue-load-price-list.ts`:** `priceLabel` returns `""` for 0 or less.
- **`scripts/import-catalogue-batch.ts`:** a new exported `batchUnitLabel` is used by both the
  create and update paths.
- **`lib/stock-import/merge.ts`:** `unitLabelFor` returns `""` for 0 or less.
- **`tests/catalogue-load-price-list.test.ts`:** the old `priceLabel(0)` → `"£0.00"` expectation
  is now `""`.
- **`tests/loader-zero-unit-label.test.ts`:** new.

## Not done

- **Item 3 (a storefront render guard)** was left out on purpose; see `plan.md`.
- **Item 4 (whether the batch loader should keep writing the price as the label)** is for the
  owner.
- **The 45 zero-price products on AFC staging** are unchanged. None of them is buyable (14 Dec
  count, #1859).
