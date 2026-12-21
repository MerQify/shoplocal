# Discount follow-ups before production (build notes)

Worktree `E:\GitRepositories\shoplocal-wt-1889` (its folder name is historical). Branch
`feature/1893-discount-followups`, created from `origin/staging` `6cae5ff6`. The worktree has its own
`npm ci`, and its `.env`/`.dev.vars` point at the dev database.

The branch has four commits:
- `1cb244cd`: `#1889`'s post-ship docs, carried here under the carry-forward rule;
- `76ab449f`: the spec;
- `4090b9fa`: the build;
- these notes.

## What changed and why

- **`lib/order-totals.ts`** (`#1893`):
  - `computeVatBreakdown` takes an optional `VatCodeSplit` and lines may carry `productId`;
  - with a split, the code's part goes over the eligible lines' rates (`splitProportionally`), and
    the rest (points) over what is left;
  - without a split, the original branch runs unchanged, so existing orders and every
    no-code/free-delivery case are bit-for-bit as before.
- **`lib/repositories/discounts.ts`:**
  - `previewCode` collects `eligibleProductIds` from the `#1889` verdicts and returns it only when
    eligibility ran;
  - `ClaimedCode` gains the field, and `claimCode` copies it.
- **`lib/repositories/orders.ts`:** `placeOrder` passes `productId` on each line, and the split
  when the claim has eligible ids.
- **Checkout preview:**
  - `CodePreview.eligibleProductIds` is set by `previewCheckoutCode` together with
    `eligibleSubtotalPence`;
  - `CheckoutSummary` passes the split from `pricing.currentCode`.
- **`lib/promotions-checkout.ts`** (`#1891`):
  - the resolver takes `accepts(code)` and wraps it so that a throw means "skip";
  - `#1889`'s `codeAppliesToBasket` and its `loadCodeEligibility` import are gone;
  - `lib/promotions-checkout-service.ts` supplies `accepts` from `previewCheckoutCode`.
- **`#1894`:**
  - `lib/abandoned-checkout/email.ts` `codeText`: the goods-code minimum wording plus
    `EXCLUDES_OFFERS_NOTE`;
  - `DiscountCodesPanel` and `PromotionForm` each gain a `data-code-stacking-rule` note.
- **Tests:**
  - new `tests/vat-code-split.test.ts` (6) and `tests/code-stacking-rule-staff.test.tsx` (2);
  - updated `promotions-checkout` (`ACCEPT_ALL` for the existing cases; a new `#1891` describe with
    4 cases replacing the `#1889` R10 block), `discounts-preview` (R3), `checkout-code-apply` (R5)
    and `abandoned-checkout` (R9).
- **Docs:** staff guide 2.34.0 and the CHANGELOG.

## Decisions taken during the build

- **Order of the two splits.** The code's split runs first, and the points remainder is
  proportional to the gross left after it. That matches `placeOrder`'s order: the code is claimed
  first, and points fill the headroom.
- **A preview per candidate.** `accepts` calls `previewCheckoutCode`, which reloads the cart, the
  method and the delivery rules each time. That is simple, and normally only one or two candidates
  match. The page then previews the winning code once more for the form, so there is a duplicate
  read on the winner.
- **Unknown-code throttle.** `previewCheckoutCode` refuses when the caller is throttled for
  unknown codes, so a throttled visitor gets no auto-apply. That is acceptable: they can still type
  a code.

## Deviations from the spec

None.

## Known-shaky areas

- **R4/R5 end to end** (a preview checkout where the order's stored VAT equals the summary's) has
  not run. Unit tests cover the arithmetic and the plumbing only.
- **R7 on preview** (below-minimum basket: no banner) has not run.
- **Checkout render time** with a preview per auto-apply candidate. Check it on staging.
- **Gates run in the build:**
  - typecheck, lint and `format:check` are clean;
  - the full vitest run (`--maxWorkers=4`): 563 files, 7,945 tests passed;
  - `npm run build` and the iOS 15.4 check (194 files) passed;
  - `kms:validate` and `kms:check-generated` pass, and the `kms/site-internal` build passed;
  - there are no `prisma/` or `wrangler` changes.
