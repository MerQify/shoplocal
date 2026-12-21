# Discount follow-ups before production (requirements)

Issues: `#1893`, `#1891`, `#1894`. Builds on `specs/2026-12-20-discount-code-no-stacking/`.

## VAT split (#1893)

R1. `computeVatBreakdown(lines, appliedDiscountPence, codeSplit?)` in `lib/order-totals.ts` accepts
an optional third argument `{ codeDiscountPence: number; eligibleProductIds: readonly string[] }`.
Each line may carry an optional `productId`.

- **Without `codeSplit`,** the result is identical to today's for every input.
- **With `codeSplit`:**
  1. The code part is `c = min(codeDiscountPence, appliedDiscountPence)`.
  2. It is apportioned over the available lines whose `productId` is in `eligibleProductIds`. The
     standard-rated share is `round(eligibleStandardGross / eligibleGross × c)`; the rest is
     zero-rated.
  3. If the eligible gross is 0, the code part falls back to today's whole-basket proportional split.
  4. The remainder, `appliedDiscountPence − c`, is apportioned in proportion to the standard and
     zero gross left after step 2.
  5. No gross goes below 0.

R2. A unit test asserts this worked example.

- **Input:**
  - line Z, zero-rated, £20.00, eligible;
  - line S, 20%, £10.00, skipped;
  - discount £2.00, all from the code; eligible ids `[Z]`.
- **With `codeSplit`:** `vatStandardPence` 167, `standardRatedNetPence` 833, `zeroRatedNetPence`
  1800.
- **Without `codeSplit`,** the same input gives today's 156, 777 and 1867.

R3. `previewCode`'s ok result carries `eligibleProductIds: string[]` whenever the `#1889` eligibility
ran: a `PERCENTAGE` or `FIXED_AMOUNT` code with a non-empty basket. It holds the ids of the lines with
an eligible verdict, and is absent otherwise. `claimCode`'s `ClaimedCode` carries the same field.

R4. `placeOrder` (`lib/repositories/orders.ts`) passes `codeSplit` to `computeVatBreakdown` when the
claimed code has `eligibleProductIds`. `codeDiscountPence` is the claimed discount, and each line
carries its `productId`.

R5. `CodePreview` (`lib/checkout-code-preview.ts`) gains an optional `eligibleProductIds`.
`previewCheckoutCode` sets it exactly when it sets `eligibleSubtotalPence` (the code applied to less
than the whole basket). `CheckoutSummary` passes `codeSplit` from the current ok code when that field
is present, so its VAT lines match R4 for the same basket.

## Auto-apply (#1891)

R6. `resolveAutoPromotionAtCheckout(prisma, vendorId, cartLines, status, accepts, now?)` takes
`accepts: (code: string) => Promise<boolean>`.

- It walks the candidates in the existing order, with the existing product, department and
  store-wide matching, and returns the first whose `accepts(code)` resolves true.
- A candidate whose `accepts` throws is skipped.
- The `#1889` `codeAppliesToBasket` check is removed, because `accepts` covers it.

R7. `getAutoPromotionForCheckout` (`lib/promotions-checkout-service.ts`) supplies `accepts` as
"`previewCheckoutCode(code)` returns `{ ok: true }`". The checkout page needs no other change.

R8. Unit tests cover:

- a below-minimum first candidate is skipped, and the next accepted one is returned;
- every candidate refused gives `null`;
- a throwing `accepts` is skipped;
- the matching rules are unchanged.

## Stated terms (#1894)

R9. Recovery email (`lib/abandoned-checkout/email.ts`), for a `PERCENTAGE` or `FIXED_AMOUNT` code:

- `codeText` ends with " Excludes items already on offer and bundles." (`EXCLUDES_OFFERS_NOTE`);
- a minimum reads "on £X or more of full-price items" instead of "on orders over £X".

`FREE_DELIVERY` text is unchanged, including "on orders over £X".

R10. The staff Discount Codes panel (`components/staff/DiscountCodesPanel.tsx`), under the "New code"
heading, renders a paragraph marked `data-code-stacking-rule` with exactly this text:

> Percentage and fixed-amount codes never apply to items already on offer: items with a was-price,
> multi-buy prices (which includes bundles) and items in another promotion with its own code. The
> minimum order counts only the items a code applies to. Free-delivery codes are not affected.

R11. The promotion form (`components/staff/PromotionForm.tsx`) shows a note marked
`data-code-stacking-rule`, reading "Excludes items already on offer and bundles.", directly under
the discount-code picker whenever the picker is shown.

## Docs and gates

R12. In `docs/staff-playbook/staff-tabs-guide.md`, the `#1889` paragraph states that:

- VAT follows the items a code applied to;
- recovery emails carry the exclusion.

The guide's version is bumped. `kms:validate` exits 0, and the `kms/site-internal` build passes.

R13. `CHANGELOG.md` has an `[Unreleased]` entry naming `#1893`, `#1891` and `#1894`.

R14. `lint`, `typecheck`, `format:check`, `npx vitest run --maxWorkers=4` and `npm run build` (with
the iOS 15.4 postbuild) all pass. No `prisma/` or `wrangler` change.
