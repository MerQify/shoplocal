# Staff products: image quick review, bulk price rules, confirm before apply (validation)

DB-touching checks run under `npm run preview` (never `npm run dev`), or on staging after the
merge. Staging checks use the AFC staging cell (`staging.aheedfoodcentre.co.uk`), signed in with a
demo ADMIN account and, where stated, a demo STAFF account.

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1  | Unit + E2E   | Component test renders a row with and without `primaryImage`: the `<img>` has the composed CDN `src` and the product-name `alt`, or the "No photo" placeholder renders. On staging, `/staff/products` shows thumbnails, and `curl` on one thumbnail `src` returns `HTTP/1.1 200`. |
| R2  | Unit         | Component test: `imageNeedsReview: true` renders the "Needs review" marker; `false` does not. |
| R3  | Unit + E2E   | Testing-library: clicking the thumbnail button opens `role="dialog"` with `aria-modal="true"` named by the product. Escape closes it, and `document.activeElement` is the thumbnail again. Check the same by keyboard on staging. |
| R4  | E2E          | Staging: open quick view on a `?needs=review` product and press Approve. The marker disappears without a reload. A DB read shows `imageNeedsReview = false` for that product. |
| R5  | E2E          | Staging: choose a gallery asset for a test product. The row thumbnail changes. The DB primary `ProductImage.hubAssetId` equals the chosen asset id. |
| R6  | E2E          | Staging as ADMIN: Generate, then Use this image. The thumbnail changes, and the hub asset is `APPROVED`. As STAFF: Generate shows "Saved to the gallery for an admin to approve" and no Use button. |
| R7  | Integration  | `tests/rbac-gate-matrix.test.ts` passes. `grep -n requireVendorRole` shows a gate in every server action the dialog calls. |
| R8  | Unit + E2E   | Unit test of the needs-filter `where` for `review`. On staging, `?needs=review` lists the same count as a DB `count` of `imageNeedsReview = true` for the vendor. |
| R9  | Unit         | `npx vitest run tests/bulk-price.test.ts --maxWorkers=4`: every mode, the 249 +10% = 274 and 250 −10% = 225 rounding cases, ≤ 0 and over-max refusals. |
| R10 | Unit         | The same test file covers the validation boundaries (0.00, 0.01, 100000.00, 100000.01, 3 decimal places, a 0.05% and a 100% decrease). |
| R11 | Unit + E2E   | Component test: "Selected" is disabled with no selection. On staging, a filter with more than 2,000 items (status All) shows the "Narrow the filters" refusal. |
| R12 | Integration  | Test against the repository's preview function: no rows change. On staging, a preview of "+10%" on 3 selected items lists 3 current → new prices that match R9, and a DB read afterwards shows the prices unchanged. |
| R12a | Integration + E2E | Test fixtures: one product per case (was-price, an active tier where 3×new ≤ group price, an active date-bounded promotion, an expired promotion, an active bundle, an inactive bundle). The preview carries exactly the expected warnings and none for the expired or inactive cases. On staging, the Apply label shows the warning count. |
| R13 | Integration  | Test: change one product's price between preview and apply. Apply returns the "Prices changed since the preview" error and no row changes. Run it against the WebSocket (`PrismaNeon`) client the code uses. |
| R14 | Integration  | After apply on staging, a DB read shows the new `basePrice`, a recomputed `unitPricePencePerBaseUnit` (equal to `deriveUnitPricePenceForSort` output) and `basePrice` in `manuallyEditedFields`. Price tier rows are unchanged. |
| R15 | Unit + Integration | A test product with `originalPrice` 300 and a new price of 300 ends with `originalPrice` null. With a new price of 280 it stays at 300. |
| R16 | Integration  | `tests/rbac-gate-matrix.test.ts` covers the new action. `tests/use-server-exports.test.ts` (or the repo's equivalent) passes. On staging the result message reads "N prices updated, M skipped". |
| R17 | Unit + E2E   | Component tests: each of quantity, low-stock and labels opens `BulkConfirmDialog` with the count and current → new rows. 60 items show 50 rows and "and 10 more". On staging, each action shows its confirmation first. |
| R18 | Unit         | Component test: Cancel calls no server action and keeps the selection and values. Apply calls the existing action exactly once. |
| R19 | Unit         | `npx vitest run tests/staff-nav-parity.test.ts tests/page-container.test.ts tests/icon-imports.test.ts tests/repository-purity.test.ts tests/repository-client-injection.test.ts --maxWorkers=4` exits 0, and `git diff` adds no allowlist entry. |
| R20 | Docs         | Read both guide diffs and map each capability sentence to a control in the diff. `npm run kms:validate` exits 0. |
| R21 | Docs         | `git diff origin/staging -- CHANGELOG.md` shows a #1786 entry. |
| R22 | Regression   | `npm run lint`, `npm run typecheck`, `npm run format:check` exit 0, and `npx vitest run --maxWorkers=4` is green. |
