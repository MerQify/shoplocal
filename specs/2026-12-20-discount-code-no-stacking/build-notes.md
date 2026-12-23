# Discount codes skip items already on offer (build notes)

Worktree `E:\GitRepositories\shoplocal-wt-1889`, branch `feature/1889-discount-no-stacking`, created from `origin/staging` `0c496af8`. It has its own `npm ci`; `.env` and `.dev.vars` are copied from the `#1872` worktree (dev database). Spec commit `345b2927`, build commit `eda8e8a1`.

## What changed and why

- **`lib/discount-eligibility.ts` (new, pure)** is the one place the owner's rule lives.
  - `evaluateLineEligibility` gives each line a verdict, with reasons in this order: out-of-scope, was-price, multi-buy, other-promotion. It returns the eligible subtotal and `inScopeCount`.
  - Helpers: `promotionTargetsProduct`, `isStoreWide`, `isWasPrice`, `isMultiBuyLine`, `codeExcludesOffers`, `EXCLUDES_OFFERS_NOTE`.
- **`lib/repositories/discounts.ts`:**
  - **`previewCode`** calls the new **`loadCodeEligibility`** for `PERCENTAGE` and `FIXED_AMOUNT` codes when `cartItems` is non-empty. That function does one `findMany` each for products, other live coded targeted promotions, and bundle items (bundle items only when a bundle is targeted).
  - It maps `NO_ELIGIBLE_ITEMS` to **`ALREADY_DISCOUNTED`** when lines were in scope but none was eligible.
  - A successful preview carries **`eligibleSubtotalPence`**.
  - `FREE_DELIVERY` keeps the pre-#1889 narrowing, moved verbatim into `legacyScopedSubtotal`.
  - `CartItemForDiscount` gains `quantity`.
- **`lib/discounts.ts`:**
  - adds the `ALREADY_DISCOUNTED` reason and message;
  - the `BELOW_MINIMUM` message gains the "Items already on offer don't count towards it." sentence.
- **Callers:**
  - `checkout-preview-service` and `orders.ts` pass `quantity`;
  - the preview service adds `eligibleSubtotalPence` to `CodePreview` only when it is below the basket subtotal;
  - `CheckoutForm` then appends "(on £Y of eligible items)".
- **Auto-apply** (`lib/promotions-checkout.ts`):
  - it now takes basket lines, not product ids, and the checkout page passes them;
  - it skips a candidate whose goods code has eligible subtotal 0;
  - its product, department and store-wide matching and its order are unchanged.
- **Flash Deals panel:**
  - `WidgetPromotion.excludesOffers` is a new field;
  - `toWidgetPromotion` takes the eligible subtotal for `addMoreLabel`;
  - `promotion-widget-service` computes it per ranked deal, with no query for an empty basket;
  - the panel renders the note.
- **Carousel:** `PromotionHero` renders the note from `promo.discountCode.kind`.
- **Docs:** staff guide 2.33.0 (a Promotions paragraph and UK-law "don't" no. 6), shopper guide 1.16.0, and the CHANGELOG.

- **Amendment R17 (21 Dec 2026, spec `44b01098`, build `ec01fedb`):** the owner decided referral codes follow the same rule, so the referral offer states its terms.
  - `referralTerms(minimumPence)` and `REFERRAL_TERMS_SHORT` in `lib/referrals.ts` are the one source.
  - The full terms appear on the Refer card (`[data-referral-terms]`), in "Ways to earn", in the email share body and in the shopper guide. X, WhatsApp and the native share sheet carry "Full-price items only.".
  - The terms text adds two facts to the owner's sentence: items in other promotions are excluded, and only full-price items count towards the minimum. Both are true of a referral code under R1, and leaving them out would make the terms incomplete.
  - Gates after R17: targeted tests, typecheck, lint and format clean; full vitest `--maxWorkers=4` 561 files, 7,933 tests passed; `npm run build` and the iOS 15.4 check passed; `kms:check-generated` current; the `kms/site-internal` build passed.

## Decisions taken during the build

- **R1's input shape.** The spec describes the input as "scope set + other-promotion product ids". The function takes the promotion targets plus a product-facts map and the bundle map instead, and derives scope itself. Same rule, fewer places to compute scope.
- **Missing product.** A product missing from the facts (deleted since it was added to the basket) is out of scope: no facts, no discount.
- **Empty basket.** An empty `cartItems` for a goods code skips the eligibility read (whole subtotal), as store-wide behaved before. The old code returned 0 for a scoped code with an empty basket. No checkout caller sends an empty basket.
- **Auto-apply's "own promotions".** These are the live **website** promotions with the same code id (what `listLivePromotions` returned). `previewCode` uses all the code's active promotions, whatever their channel. They differ only for a code that is also attached to a non-website promotion.
- **Two-step "Ending soon"/"New" untouched.** No change to placement.

## Deviations from the spec

None in behaviour. R1's signature differs as described above.

## Known-shaky areas

- **Multi-buy detection** compares `lineTotalPence` with today's `basePrice × quantity`. The checkout preview recomputes line totals from live prices, so they agree. An order line priced before a staff price change in the same second could misread; this is the same window the existing totals already have.
- **Category depth.** The department rule is one level (category or its parent), exactly as before #1889. A grand-child category is not matched.
- **Auto-apply now runs up to one eligibility read per candidate** (normally one or two). Watch checkout render time on staging.
- **Not yet checked in a real checkout:** R7, R11 and R12 on `npm run preview`, and staging SC-1 with test cards. Unit and integration tests cover the arithmetic and the wiring only.
