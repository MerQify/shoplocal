# Staff products save fixes: validation

Tracking issue #1857. Criteria follow `requirements.md`.

- [x] R1, R2, R5: `tests/staff-products-save-fixes.test.tsx` covers four planner cases:
  - an active product moving to another category;
  - an active product already in the destination;
  - no destination;
  - an unknown category.

  It also checks that an inactive product is still `ENABLE` and that `DISABLE` ignores the
  destination.
- [x] R1, R3, R4: the same file runs `previewBulkAction` and `applyBulkAction` against an in-memory
  transaction client. It checks three things:
  - the preview plans the move;
  - apply writes only `categoryId`, with an `updateMany` conditional on
    `restriction: null, isActive: true`;
  - a destination that is not the vendor's moves nothing.
- [x] R6: `willUpdate` in `StickyBulkActionBar` counts every outcome except `SKIPPED` and
  `NO_CHANGE`, so a `MOVE_CATEGORY` plan enables **Confirm & Apply**. This was checked by reading
  the code; it was not exercised in a browser here.
- [x] R7: a refused save keeps the typed name, unit label and unit.
  - **Shown to fail against the old form.** With `<form action>` restored, the test fails: the
    fields reset.
  - **Passes with the fix.**
- [x] R8: after a successful save the fields remount from the stored product, through the `key` on
  the layout. This was checked by reading the code; it is not covered by a test.
- [x] R9–R11: blank amount with kilogram, litre and each gives 1. Grams and millilitres are refused
  with the new message. Both blank, amount without unit, 0 and 1.5 behave as before.
  `tests/net-content-suggestions-repository.test.ts` passes unmodified.
- [x] R12: a blank unit label parses to `""`, and the input has no `required`.
  `tests/catalogue-form.test.ts`'s old "rejects an empty unit label" case now asserts acceptance.
- [x] R13: the full suite passes with `npx vitest run --maxWorkers=4`: 547 files, 7697 tests.
  `lint`, `typecheck` and `format:check` pass.

## Result

All criteria above passed on 14 Dec 2026. Validated in the session that built it, so not
independent.

## Staging checks (after the staging merge)

On https://staging.aheedfoodcentre.co.uk/staff/products, as a store admin:

1. **Bulk move.**
   1. Tick 2 live products in one category.
   2. Choose **Move to Active**, pick another category, and press **Apply action**.
   3. **Expected:** the preview says "2 selected, 2 will change" and **Confirm & Apply** is
      enabled.
   4. Apply. **Expected:** both products are listed under the new category.
2. **Refused save keeps edits.**
   1. Open a product. Change its name, set **Net content unit** to Grams and leave the amount
      empty.
   2. Press **Save changes**.
   3. **Expected:** the message names grams or millilitres, and the new name is still in the field.
3. **Per kg.**
   1. On the same product, set the unit to Kilograms with an empty amount, and save.
   2. **Expected:** "Product saved", and the amount field now shows 1.
   3. Reload. **Expected:** the change is still there.
4. **Optional unit label.** Clear **Unit label** and save. **Expected:** it saves.

**Staging result (14 Dec 2026):** the owner ran the checks above on staging and reported "remaining changes look good".
