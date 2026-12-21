---
id: discount-followups
title: "Discount follow-ups before production: VAT split, auto-apply, stated terms (plan)"
audience: [dev]
type: spec
status: approved
version: "1.0.0"
updated: 2026-12-21
visibility: internal
summary: "#1893, #1891, #1894: VAT apportions a code's discount over the lines it applied to; checkout auto-apply fills in only a code the preview accepts; recovery emails and staff code screens state that codes skip offers."
tags: [discounts, checkout, vat, promotions, consumer-law]
related: [discount-code-no-stacking, promotions-corner-widget]
---

# Discount follow-ups before production (plan)

## Why

Production is live and trading. Staging carries `#1871`, `#1872` and `#1889`, and a staging → main
promotion takes all of them together. The owner's critical review on 21 Dec 2026 found three gaps
that would ship a half-finished feature:

1. **VAT (`#1893`).** `computeVatBreakdown` (`lib/order-totals.ts`) spreads an order's whole
   discount over standard- and zero-rated lines in proportion to the whole basket. Since `#1889`, a
   code takes money off eligible lines only. When eligible and skipped lines have different VAT
   rates, the VAT stored on the order and shown at checkout is wrong.
2. **Auto-apply (`#1891`).** `resolveAutoPromotionAtCheckout` fills in a code without checking the
   code's minimum spend, per-customer limit, dates or user restriction. Checkout then says
   "Promotion applied" and straight away refuses the code. `#1889` makes this more common, because
   the minimum now counts eligible items only.
3. **Stated terms (`#1894`).** Checkout-recovery emails, live in production, promise "X% off" with
   no exclusions. The staff Discount Codes screen and the promotion form don't tell staff that codes
   skip items already on offer.

## Owner decisions this spec encodes (21 Dec 2026)

- "go" on the three-issue fix slice, as one slice, ahead of the production promotion; spec approved the same day.
- #1880 leaves the release order and follows this release.
- No new discount rule: this applies `#1889`'s rule consistently.

## Scope

- **VAT split.** `computeVatBreakdown` takes an optional code split: the code's discount and the
  product ids it applied to.
  - The code part is apportioned over the eligible lines' rates.
  - The rest of the discount (loyalty points, which apply to the whole basket) is apportioned over
    what remains.
  - With no split given, behaviour is exactly as before.

  How the eligible ids reach it:
  - `previewCode` returns them when it ran the `#1889` eligibility check;
  - `claimCode` carries them out, and `placeOrder` passes them to `computeVatBreakdown`;
  - the checkout preview (`CodePreview`) carries them to the browser, and `CheckoutSummary` passes
    them too, so the preview and the stored order agree;
  - `FREE_DELIVERY` codes have no eligibility run and keep the proportional split.
- **Auto-apply.** The resolver takes an `accepts(code)` check. It returns the first matching
  candidate (same priority and the same product, department and store-wide matching as now) whose
  code is accepted.
  - The service supplies `accepts` from the same preview the Apply button uses
    (`previewCheckoutCode`). So a code is filled in only when checkout would accept it for this
    shopper and this basket.
  - This replaces `#1889`'s narrower eligible-subtotal check, which it includes.
- **Stated terms.**
  - **Recovery email:** a percentage or fixed-amount code's callout ends with "Excludes items
    already on offer and bundles.", and its minimum reads "on £X or more of full-price items".
  - **Staff Discount Codes panel:** a rule note under "New code".
  - **Promotion form:** the short note under the discount-code picker.
- **Docs:**
  - the staff guide's `#1889` paragraph gains the VAT and recovery-email sentences;
  - the CHANGELOG.

## Deliberately excluded

- VAT on the delivery fee, and how a free-delivery discount affects goods VAT. Both are unchanged
  from today and outside this rule.
- Re-stating VAT on orders already placed on staging. Production has no `#1889` orders yet.
- `#1890` (referral offer settings, boost, Flash Deal length) and `#1888` (tags).
- Recovery email template overrides. The terms are part of the code-built callout, which overrides
  cannot change.

## Risks

- The VAT change touches every order's stored VAT figures. The no-split path must stay bit-for-bit
  the same, and a test pins it.
- Auto-apply now runs a full preview per matching candidate (normally one or two). Watch checkout
  render time on staging.
