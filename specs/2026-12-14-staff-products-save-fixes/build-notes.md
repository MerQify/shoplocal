# Staff products save fixes: build notes

Issue #1857.

- **Worktree:** `E:\GitRepositories\shoplocal-wt-staff-products`
- **Branch:** `feature/staff-products-save-fixes`, cut from `origin/staging` at `7c7e3bd9`
- **Session:** Claude Opus 5.5, one session. The owner's request named the scope.

## What changed and why

- **`lib/product-restriction.ts`**
  - A new `MOVE_CATEGORY` outcome.
  - `BulkCandidate.categoryId`, optional: absent means unknown, and never plans a move.
  - A `BulkConfirmation` type carrying `destinationCategoryId`.
  - `bulkEnableOutcome` returns `MOVE_CATEGORY` for an active product whose category differs from
    the destination.
- **`lib/repositories/product-restrictions.ts`**
  - `loadBulkCandidates` selects `categoryId`.
  - The new `ownCategoryIdOrNull` checks that the destination is the vendor's own.
  - `previewBulkAction` takes the destination.
  - `applyBulkAction` plans against the checked destination, and writes `MOVE_CATEGORY` with a
    conditional `updateMany` on the transaction (WebSocket) client.
- **`lib/product-restrictions-service.ts`** and **`features/admin/product-restrictions.ts`** pass the
  destination into the preview.
- **`lib/catalogue-form.ts`**
  - A blank amount means 1 for `KILOGRAM`, `LITRE` and `EACH`.
  - Grams and millilitres get a clearer refusal.
  - `unitLabel` is optional.
- **`components/staff/ProductForm.tsx`**
  - Submits through `onSubmit` + `startTransition(() => action(formData))` instead of
    `<form action>`, so React 19's post-action reset no longer wipes edits on a refused save.
  - The layout is keyed on the stored product, so a successful save remounts with saved values.
  - The unit label input lost `required`, and two labels gained hints.
- **`docs/staff-playbook/staff-tabs-guide.md`** 2.28.0 documents the move, per-kg net content, the
  optional label and kept edits.

## Deviation from the #1131 pattern

`CategoryForm` echoes submitted values back through the action state. `ProductForm` has about 40
fields, plus vendor attributes and allergen fields, so an echo would touch every field. Avoiding
the reset fixes all of them at once. If the form is ever moved back to `<form action>`, the R7 test
fails.

## Known-shaky areas

- **R6 and R8 were not exercised in a browser.** The browser extension was not connected this
  session. The staging checks in `validation.md` cover them.
- **What triggered issue 3 on production is not proven.** AFC staging has no product with a unit
  but no amount: a read-only count on 14 Dec found 0 of 6,415. Production was not queried. The
  likeliest path is staff choosing Kilograms with no amount, which now saves as 1.
- **A destination that stops being valid between preview and apply.** The active products are then
  reported as "Already in that state", not as failed. It is rare, and nothing is written.
