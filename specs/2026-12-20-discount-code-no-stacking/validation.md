# Discount codes skip items already on offer (validation)

Risk-based: this changes checkout money, so unit tests prove the arithmetic and the repository tests prove the wiring. A real checkout on `npm run preview` (dev database) and then staging, with test cards, proves the charged amount.

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1 | Unit | `npx vitest run tests/discount-eligibility.test.ts` passes. `grep -nE "@prisma\|lib/db\|next/" lib/discount-eligibility.ts` prints nothing. Read the reason order in the source: out-of-scope, was-price, multi-buy, other-promotion. |
| R2 | Unit | The same test file has cases for: no own promotion (store-wide); a store-wide own promotion; a product target; a department target (child category included); and a bundle target (constituents in scope, other products out of scope). |
| R3 | Integration | The discounts repository test passes: a `FREE_DELIVERY` case returns the same discount as on `origin/staging` for a basket with was-price lines. Read `previewCode`: each entity is read at most once, via `findMany` on the injected `db`. |
| R4 | Unit + read | `grep -n "quantity" lib/checkout-preview-service.ts lib/repositories/orders.ts` shows it passed in both `cartItems` maps. `claimCode` still calls `previewCode`. |
| R5 | Unit | The repository test asserts `ALREADY_DISCOUNTED` for an in-scope basket of only was-price and multi-buy lines, and `NO_ELIGIBLE_ITEMS` for a basket wholly outside a department code's scope. `refusalMessage` returns the exact strings. |
| R6 | Unit | R8(f) passes. The exact `BELOW_MINIMUM` string is asserted. |
| R7 | E2E (preview) | `npm run preview`, dev database, test data below. With basket X (full-price + was-price), apply code `VAL1889-10`: the status reads "Code VAL1889-10 applied: −£… (on £… of eligible items)." With basket Y (full-price only), there is no "(on … )" suffix. |
| R8 | Unit | The six worked examples pass with the exact pence. |
| R9 | Unit | The own-target case passes both ways. |
| R10 | Unit | The test for `resolveAutoPromotionAtCheckout` covers a basket of only discounted lines: the first coded candidate is skipped and the next one is returned. With no candidate left, it returns null. |
| R11 | Unit + E2E | Component tests assert the text for `PERCENTAGE` and `FIXED_AMOUNT` and its absence for `FREE_DELIVERY` or no code. On preview, the Flash Deals panel shows the line under the test deal. `curl -s 127.0.0.1:8787/api/promotions/widget` has `"excludesOffers":true` and no `code` field. |
| R12 | Unit + E2E | A unit test covers the eligible-subtotal gap. On preview, basket X with a £30.00 minimum deal: "Add £… more" equals £30.00 minus the eligible part, not minus the whole basket. |
| R13 | Read | Both guides carry the rule and bumped versions. `npm run kms:validate` exits 0. The `kms/site-internal` Next build succeeds. |
| R14 | Unit | `npx vitest run --maxWorkers=4`: all files pass. |
| R15 | Read | `git diff origin/staging -- CHANGELOG.md` shows the `[Unreleased]` entry. |
| R16 | Gates | `npm run lint`, `npm run typecheck`, `npm run format:check`, `npm run build` (including postbuild) all exit 0. |
| R17 | Unit + E2E | `tests/rewards-components.test.tsx` asserts the exact terms text in the card (`[data-referral-terms]`) and in "Ways to earn". `tests/referrals.test.ts` asserts the email body carries `referralTerms` and the X and WhatsApp messages contain "Full-price items only.". On preview, `/account/loyalty` shows the terms under the offer sentence. `grep -n "full-price" docs/shopper-help/shopping-guide.md` shows the referral paragraph. |

### Test data (dev database for preview; recreated on staging for the staging checks)

Set up with a guarded script, and set every row inactive afterwards:
- **`VAL1889-10`:** a store-wide 10% code, no minimum, live now.
- **`VAL1889-MIN30`:** a store-wide 10% code with a £30.00 minimum, attached to a live Flash Deal (≤ 72 h).
- **A department promotion:** a live promotion on one department, with its own 15% code `VAL1889-DEPT`.
- **Basket X:**
  - one full-price product;
  - one product with a was-price;
  - one product at its multi-buy quantity;
  - one product in the `VAL1889-DEPT` department.
- **Basket Y:** full-price products only, none in that department.

## Staging checks

### SC-1: A code doesn't stack on offers

- **Covers:** #1889
- **Prerequisites:**
  - the staff admin account and the demo customer account for the staging site (passwords from the owner);
  - Stripe test cards;
  - the test data above, created on that staging database.
- **Automated tests:** `tests/discount-eligibility.test.ts`, the discounts repository test.

1. Signed in as the demo customer, put basket X in the cart and go to checkout. Enter `VAL1889-10`.
   *Expected:* the discount is 10% of the full-price product only, and the status says "(on £… of eligible items)". **Fail** if 10% of the whole basket is taken.
2. Pay with the Stripe test card 4242 4242 4242 4242.
   *Expected:* the order's discount equals what step 1 showed.
3. Empty the cart. Add only the was-price product and the multi-buy quantity, then enter `VAL1889-10`.
   *Expected:* "This code doesn't apply to items already on offer, multi-buy prices or items in another promotion." No discount.
4. Basket Y with `VAL1889-10`.
   *Expected:* 10% of the whole basket, with no "(on … )" text.
5. Open the home page and the Flash Deals panel.
   *Expected:* the `VAL1889-MIN30` deal shows "Excludes items already on offer and bundles.". With basket X, "Add £… more" counts only the eligible items.
6. Afterwards: set every `VAL1889` code and promotion inactive, and refund the test payments.
   *Expected:* the panel and carousel no longer show the `VAL1889` deals, and Stripe shows the test
   payments refunded.

## Results

### Run 1: 21 Dec 2026, build `ec01fedb` (notes `d5fbf6b0`) on spec `44b01098`: PASS locally, SC-1 pending

**Not independent:** the same session that wrote the spec and the build, on Opus 5.5, by the owner's choice (validate in-session under 60% context). Preview ran on the dev database (`ep-withered-wildflower`, checked against every `secrets/*.vars` host first) with a guarded scratch script. Dev has no active product with a was-price or multi-buy tier and no stock on the chosen products, so the script also set these temporarily, saved the originals and restored them afterwards ("tier removed 1, stock restored 5, deactivated promos 3 codes 3, was-price restored 1"):
- **Full price:** Everyday Semolina 1kg, £16.44.
- **Was-price:** Value Tea 5kg, £6.44 (was £7.99).
- **Multi-buy:** Golden Dates 5kg, at a temporary "2 for £10.00".
- **Other promotion:** Family Rice 1kg, £13.18, in a temporary Middle Eastern promotion with code `VAL1889-DEPT` (15%).

Chrome ran as a guest at 1280 × 551.

| Req | Result | Evidence |
| --- | --- | --- |
| Pre-flight | Pass | Full lint is clean. Typecheck, `format:check`, the full suite (`--maxWorkers=4`: 561 files, 7,933 tests, 1 skipped), `npm run build` and the iOS 15.4 check (194 files) pass at `ec01fedb`. `d5fbf6b0` changes only build notes. `kms:check-generated` is current, `kms:validate` exits 0, and the `kms/site-internal` build passes. |
| R1, R2, R8, R9 | Pass | `tests/discount-eligibility.test.ts` passes. The `grep` for `@prisma`, `lib/db` or `next/` prints nothing. The reason order in the source is out-of-scope, was-price, multi-buy, other-promotion. The scope cases and the six worked examples are present and pass. |
| R3 | Pass | Read: FREE_DELIVERY goes to `legacyScopedSubtotal`, which is the pre-#1889 logic unchanged. `loadCodeEligibility` makes one `findMany` each for products, other promotions and bundle items, on the injected client. Line totals come from `tieredLineTotalPence`, so the multi-buy test (below `basePrice × quantity`) is true only for a tiered line. |
| R4 | Pass | `quantity` is passed in `checkout-preview-service.ts:72` and in both `cartItems` maps in `orders.ts`. `claimCode` calls `previewCode` (`discounts.ts:408`). |
| R5 | Pass, plus E2E | Repository tests pass. **On preview:** a basket of only the tea and the 2 dates with `VAL1889-10` gives "This code doesn't apply to items already on offer, multi-buy prices or items in another promotion." and the total stays £16.44. |
| R6 | Pass | The exact `BELOW_MINIMUM` string is asserted. It also showed on preview (see the finding below). |
| **R7** | **Pass (E2E)** | **Basket X** (semolina, tea, 2 dates, rice; £46.06) with `VAL1889-10`: "Code VAL1889-10 applied: −£1.64 (on £16.44 of eligible items).", total £44.42, so only the semolina was discounted. **Basket Y** (semolina and Everyday Bread 2kg; £23.35): "Code VAL1889-10 applied: −£2.33.", with no suffix. |
| R10 | Pass, plus E2E | Unit tests pass. **On preview:** basket X auto-applied `VAL1889-DEPT` on the rice only (−£1.97, total £44.09). The offers-only basket got no auto-apply. |
| **R11** | **Pass (E2E)** | `/api/promotions/widget` gives `"excludesOffers":true` and no `code` key. The note shows under the deal in the open Flash Deals panel and under the department promotion in the carousel (screenshots). |
| **R12** | **Pass (E2E)** | With basket X, the `VAL1889-MIN30` deal (£30 minimum) shows "Add £13.56 more to use this deal", which is £30.00 − £16.44. Based on the whole basket, it would have shown nothing. |
| R13 | Pass | Staff guide 2.32.0 → 2.33.0 and shopper guide 1.15.0 → 1.16.0 against `origin/staging`. Both state the multi-buy/bundle rule. `kms:validate` exits 0, and the docs site builds. |
| R14 | Pass | As in the pre-flight row. |
| R15 | Pass | The CHANGELOG `[Unreleased]` entry, including the R17 line. |
| R16 | Pass | As in the pre-flight row. |
| **R17** | **Pass (E2E, signed out)** | The Rewards panel's "Refer your friends" card shows the exact terms in `[data-referral-terms]`, directly under the offer sentence. "Ways to earn" shows the second copy. Unit tests cover the email and short share messages. The signed-in `/account/loyalty` page was not opened (it is the same component; covered by the unit test only). |
| SC-1 | Unverified | Staging only, after the merge. Needs a real test-card order (step 2). |

**Finding, out of scope (not a #1889 regression):** auto-apply ignores a code's minimum spend. Basket Y (£23.35) auto-filled the £30-minimum Flash Deal code `VAL1889-MIN30` and showed "Promotion applied", followed at once by the `BELOW_MINIMUM` refusal. `origin/staging`'s `lib/promotions-checkout.ts` has no minimum check either. #1889 makes it a little more likely, because the minimum now counts eligible items only. It is tracked as #1891.

**Note:** stopping preview ended every `workerd.exe` on the machine, not only this worktree's.
