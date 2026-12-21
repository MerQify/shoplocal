# Discount codes skip items already on offer (requirements / acceptance criteria)

Closes `#1889`. A `PERCENTAGE` or `FIXED_AMOUNT` discount code takes money off only basket lines that are not already discounted.

Already discounted means any of:
- a was-price;
- a multi-buy price, which covers every bundle saving;
- a target of another live promotion with its own code.

One pure module decides this. The checkout preview, the charged order, checkout auto-apply and the Flash Deals panel all use it. The reasoning is in `plan.md`.

**Terms used below**
- **Line:** one basket or order line: `productId`, `quantity`, `lineTotalPence`.
- **Was-price line:** the product's `originalPrice` is not null and is greater than its `basePrice`.
- **Multi-buy line:** `lineTotalPence < basePrice × quantity`, with `basePrice` read from the database at evaluation time.
- **Live promotion:** `isActive`, with `startsAt` null or ≤ now, and `endsAt` null or ≥ now. This is the window `previewCode` uses today.
- **Coded promotion:** a live promotion with a non-null `discountCodeId`.
- **A promotion's target products:**
  - `productId`;
  - every product whose `categoryId` equals the promotion's `categoryId`, or whose category's `parentId` equals it (the one-level rule `previewCode` uses today);
  - every constituent product of its `bundleId`.

  A promotion with none of the three set is **store-wide** and has no target products.
- **Own promotions:** the live promotions linked to the code being evaluated.
- **Other promotions:** the coded promotions of the same vendor linked to a *different* code.

---

R1. `lib/discount-eligibility.ts` exports a pure function. Its input is:
    - the lines;
    - a product-facts map (`basePrice`, `originalPrice`);
    - the code's scope: `"store-wide"`, or a set of in-scope product ids;
    - the set of product ids targeted by other promotions.

    It returns, per line, `eligible: true` or one reason: `"out-of-scope"`, `"was-price"`, `"multi-buy"` or `"other-promotion"`. It also returns `eligibleSubtotalPence`, the sum of the eligible lines' `lineTotalPence`.

    Reasons are applied in the order listed, and the first match wins. A line in the code's scope is never given `"other-promotion"` (own target wins). The module imports nothing from `@prisma/*`, `lib/db` or `next/*`.

R2. The code's scope is `"store-wide"` when it has no own promotions, or when any own promotion is store-wide. Otherwise it is the union of its own promotions' target products, **including bundle constituents**.

    The bundle-constituent part is new: today a bundle-targeted own promotion falls back to the whole basket.

R3. `previewCode` in `lib/repositories/discounts.ts` uses R1 for `PERCENTAGE` and `FIXED_AMOUNT` codes whenever `cartItems` is supplied:
    - it passes the R1 `eligibleSubtotalPence` to `evaluateCode`;
    - it reads the facts R1 needs with `findMany` calls, at most one per entity (products, categories, bundle items, other promotions), on the client it was given;
    - `FREE_DELIVERY` codes are evaluated exactly as before this slice.

R4. `CartItemForDiscount` gains `quantity: number`. Both callers pass it:
    - `lib/checkout-preview-service.ts`;
    - `claimCode`'s caller in `lib/repositories/orders.ts`.

    `claimCode` reaches its decision through `previewCode`, as today, so the preview and the charged order use one evaluation.

R5. When at least one line is in the code's scope but the eligible subtotal is 0, `previewCode` returns `{ ok: false, reason: "ALREADY_DISCOUNTED" }`. `refusalMessage("ALREADY_DISCOUNTED")` returns exactly:

    > This code doesn't apply to items already on offer, multi-buy prices or items in another promotion.

    When every line is `"out-of-scope"`, the existing `NO_ELIGIBLE_ITEMS` reason and message are returned unchanged.

R6. Minimum spend is judged on the eligible subtotal. `refusalMessage("BELOW_MINIMUM")` returns exactly:

    > Your order isn't large enough for that discount code. Items already on offer don't count towards it.

R7. A successful preview also returns `eligibleSubtotalPence`. When it is lower than the basket's pre-discount subtotal, the checkout's applied-code status text (`components/checkout/CheckoutForm.tsx`) reads:

    > Code `CODE` applied: −£X.XX (on £Y.YY of eligible items).

    Otherwise it is unchanged.

R8. Worked examples. These pass as unit tests of R1 plus `evaluateCode`, for a store-wide 10% code:
    - **(a) No discounted lines:** basket £20.00 full-price + £10.00 full-price → discount £3.00.
    - **(b) A was-price line is skipped:** £20.00 full-price + £10.00 was-price line → £2.00.
    - **(c) A multi-buy line is skipped:** £20.00 full-price + a multi-buy line charged £18.00 for 4 × £5.00 → £2.00.
    - **(d) A line targeted by another coded promotion is skipped:** £20.00 full-price + £10.00 in that promotion's department → £2.00.
    - **(e) Only discounted lines:** the basket holds only was-price and multi-buy lines → `ALREADY_DISCOUNTED`.
    - **(f) Minimum spend on the eligible subtotal:** a minimum spend of £25.00 with eligible £20.00 out of a £30.00 basket → `BELOW_MINIMUM`.

R9. Own target wins over "another promotion". A 20% code whose own promotion targets department D, while another coded promotion also targets D:
    - a £10.00 full-price line in D is eligible, giving £2.00;
    - the same line is skipped for any **other** store-wide code.

R10. `resolveAutoPromotionAtCheckout` (`lib/promotions-checkout.ts`) does not return a promotion whose code R1 + `evaluateCode` would refuse with `ALREADY_DISCOUNTED` or `NO_ELIGIBLE_ITEMS` for the basket. It continues to the next candidate in its existing priority order.

    Its existing product and department matching, audience rule (#1872 R9) and order are otherwise unchanged.

R11. The Flash Deals panel (`components/promotions/PromotionWidget.tsx`) and the landing carousel (`components/layout/PromotionHero.tsx`) render the text "Excludes items already on offer and bundles." for a promotion whose discount code `kind` is `PERCENTAGE` or `FIXED_AMOUNT`, and not otherwise.

    The flag reaches the client as a boolean on the existing props/JSON (`WidgetPromotion.excludesOffers`, and the hero's promotion shape). No code value is added to the widget JSON.

R12. The panel's `addMoreLabel` (#1872 R8) is computed from the basket's eligible subtotal for that deal's code, using R1 with the same facts R3 reads, instead of the whole basket subtotal.

R13. Docs:
    - `docs/staff-playbook/staff-tabs-guide.md` states the rule in its Promotions section and in "Flash Deals and UK consumer law", with a bumped version;
    - `docs/shopper-help/shopping-guide.md` states it in plain words, with a bumped version.

    Both say that multi-buy prices are skipped and that this is how bundle savings are recognised.

R14. Tests:
    - a unit test file for R1, R2 and R8–R9;
    - repository tests for R3 to R6 against a mocked client (the existing discounts repository test pattern);
    - tests for R10 and R11.

    `npx vitest run --maxWorkers=4` passes.

R15. `CHANGELOG.md` updated (Gate 4).

R16. `lint`, `typecheck`, `test` and `format:check` all remain green after this slice. `npm run build` and its iOS 15.4 postbuild check pass.

R17. (Amendment, 21 Dec 2026.) The referral offer states its terms wherever it is stated. One function in `lib/referrals.ts`, `referralTerms(minimumPence)`, returns exactly:

    "Referral discounts apply to full-price items only. Sale items, multi-buys and bundles are excluded, as are items in other promotions. Only full-price items count towards the £20.00 minimum."

    with the minimum formatted from its argument. It is shown:
    - on the "Refer your friends" card (`components/rewards/ReferralCard.tsx`), as its own paragraph marked `data-referral-terms`, directly under the offer sentence, for signed-in and signed-out shoppers;
    - in the "Ways to earn" referral item (`components/rewards/WaysToEarnAccordion.tsx`);
    - in the email share body built by `buildShareLinks`.

    The shorter share messages (X, WhatsApp, the native share sheet), which have little room, include "Full-price items only." before the link The shopper guide's referral paragraph states the same terms.
