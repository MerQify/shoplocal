# Discount follow-ups before production (validation)

Risk-based: R1–R5 change the stored VAT on every order with a code. The unit tests pin both paths,
and a preview checkout compares the summary with the stored order.

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1, R2 | Unit | The `computeVatBreakdown` tests pass. They include the R2 example both ways, and a regression on existing cases: no `codeSplit` gives exactly the pre-change values. |
| R3 | Unit | The discounts repository test asserts `eligibleProductIds` for a mixed basket, and its absence for `FREE_DELIVERY`. `claimCode`'s claim carries it. |
| R4 | Unit + E2E | `grep -n "codeSplit" lib/repositories/orders.ts` shows the call. On `npm run preview` with dev data, use a mixed-rate basket where the code applies only to a zero-rated line. The order row's VAT equals the summary's VAT line (read with a read-only dev query). |
| R5 | Unit + E2E | The checkout summary test asserts the R2 figures for the same basket. On preview, the VAT line matches R4's order. |
| R6, R8 | Unit | `tests/promotions-checkout.test.ts` covers R8's four cases. `grep -n "codeAppliesToBasket" lib/promotions-checkout.ts` prints nothing. |
| R7 | E2E | On preview, with a live store-wide Flash Deal code that has a £30.00 minimum: a £23 basket shows no "Promotion applied" banner and an empty code field. A basket with more than £30.00 of full-price items has the code filled in. |
| R9 | Unit | The recovery email test asserts the percentage text with the note and the "full-price items" minimum, and that the free-delivery text is unchanged. |
| R10, R11 | Unit | Component tests find `[data-code-stacking-rule]` with the exact text on both screens. |
| R12 | Read + build | The guide carries both sentences and a bumped version. `npm run kms:validate` exits 0. The `kms/site-internal` build passes. |
| R13 | Read | `git diff origin/staging -- CHANGELOG.md` shows the entry. |
| R14 | Gates | All the commands exit 0. `git diff --name-only origin/staging` lists no file under `prisma/` and none with `wrangler` in its name. |

## Staging checks

### SC-1: VAT and auto-apply on staging

- **Covers:** #1893, #1891
- **Prerequisites:**
  - the staff admin and demo customer accounts for the staging site;
  - Stripe test cards;
  - a live store-wide 10% code with a £30.00 minimum, on a Flash Deal;
  - one zero-rated full-price product, and one 20% product with a was-price.
- **Automated tests:** the `computeVatBreakdown` tests, `tests/promotions-checkout.test.ts`.

1. As the customer, take a basket under £30.00 to checkout.
   *Expected:* no "Promotion applied" banner, and the code field is empty.
2. Add the zero-rated product until the full-price part is over £30.00, plus the 20% was-price
   product.
   *Expected:* the code is filled in. The VAT line equals one-sixth of the 20% product's price,
   because the discount did not reduce it.
3. Pay with `4242 4242 4242 4242`.
   *Expected:* the order's VAT on the staff order page equals step 2's.
4. Afterwards, set the code and the Flash Deal inactive, and refund the test payment.
   *Expected:* the panel no longer shows the deal, and Stripe shows the refund.

## Results

### Run 1: 21 Dec 2026, build `4090b9fa` (notes `133ab7cd`) on spec `76ab449f`: PASS locally, SC-1 pending

**Not independent:** the same session that wrote the spec and the build, on Opus 5.5. The owner invoked `/validate` without a Clear. Because this changes stored VAT, a fresh-session re-check before production is still recommended.

Preview ran on the dev database (`ep-withered-wildflower`). A guarded scratch script set temporary stock on three products, a was-price on one, and a live store-wide 10% code `VAL1893-MIN30` (£30.00 minimum) on a 48-hour Flash Deal. It restored them afterwards ("restored 3", "deactivated promos 1 codes 1"). The products:
- Everyday Semolina 1kg, £16.44, 0% VAT;
- Traditional Chickpeas 1L, £21.37, 0% VAT;
- BRAGG APPLE CIDER, £5.99, 20% VAT, with a was-price of £6.99.

| Req | Result | Evidence |
| --- | --- | --- |
| Pre-flight | Pass | Full `npm run lint` is clean. At `4090b9fa`: typecheck, `format:check`, the full suite (`--maxWorkers=4`: 563 files, 7,945 tests, 1 skipped), `npm run build` and the iOS 15.4 check (194 files), `kms:validate`, `kms:check-generated` and the `kms/site-internal` build all pass. `133ab7cd` adds only build notes. |
| R1, R2 | Pass | `tests/vat-code-split.test.ts` passes. It asserts the R2 example both ways (167/833/1800 with the split, 156/777/1867 without), the points remainder, the fallback when no eligible id matches, and no discount. The no-split branch is the pre-change code, unchanged. |
| R3 | Pass | `tests/discounts-preview.test.ts`: `eligibleProductIds` is `[FULL]` for the mixed basket and absent for `FREE_DELIVERY`. The `claimCode` claim carries `[FULL]`. |
| **R4** | **Pass (E2E)** | `orders.ts` passes `productId` and the split. **Preview order `AHE-20261221-MMPJ7T`** (guest, Click & Collect, stopped at Stripe's test page, not paid): `subtotalPence` 4380, `discountPence` 378, `vatStandardPence` 100, `vatZeroPence` 0. That is 599 / 6, which equals the summary. The old method would have stored 91. |
| **R5** | **Pass (E2E)** | The `checkout-code-apply` summary test asserts £1.67, not £1.56. On preview, the summary read "Includes UK VAT £1.00, Standard-rated (20%) £1.00" with the code applied to "£37.81 of eligible items". |
| R6, R8 | Pass | `tests/promotions-checkout.test.ts` (16) covers a refused first candidate, all refused, a throwing check, and a non-matching candidate never asked. `grep codeAppliesToBasket lib/promotions-checkout.ts` prints nothing. |
| **R7** | **Pass (E2E)** | **Semolina only (£16.44):** the code field is empty, with no "Promotion applied" banner and no note. Run 1 of `#1889` showed a banner then a refusal for the same case. **Semolina, Chickpeas and the cider:** the banner shows, and the code is filled in and accepted, "−£3.78 (on £37.81 of eligible items)". |
| R9 | Pass | `tests/abandoned-checkout.test.ts`: the percentage code's HTML has "on £20.00 or more of full-price items, until 20 November" and the note. The free-delivery code keeps "on orders over £20.00" with no note. |
| R10, R11 | Pass (rendered in jsdom) | `tests/code-stacking-rule-staff.test.tsx` renders both components and matches the exact text, and the note sits in the picker's container. They were not opened in a signed-in staff browser. |
| R12 | Pass | Staff guide 2.33.1 → 2.34.0 with the VAT, auto-apply and recovery-email sentences. `kms:validate` exits 0, and the docs site builds. |
| R13 | Pass | The CHANGELOG `[Unreleased]` entry names all three issues. |
| R14 | Pass | As in the pre-flight row. There are no `prisma/` or `wrangler` changes. |
| SC-1 | Unverified | Staging only, after the merge, with a paid test-card order. |

**Left on dev:** the unpaid test order `AHE-20261221-MMPJ7T` (`PENDING_PAYMENT`, guest). Its products' stock was restored to the original `UNKNOWN`/0 rows.

