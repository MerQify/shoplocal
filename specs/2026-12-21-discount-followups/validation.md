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
