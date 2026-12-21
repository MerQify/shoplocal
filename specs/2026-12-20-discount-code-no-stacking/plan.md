---
id: discount-code-no-stacking
title: "Discount codes skip items already on offer (plan)"
audience: [dev]
type: spec
status: approved
version: "1.1.0"
updated: 2026-12-21
visibility: internal
summary: "#1889: a percentage or fixed-amount discount code no longer stacks on items with a was-price, multi-buy-priced lines (which covers every bundle saving) or items targeted by another live promotion with its own code."
tags: [discounts, checkout, promotions, consumer-law]
related: [promotions-corner-widget]
---

# Discount codes skip items already on offer (plan)

**Goal:** a discount code takes money off only what is not already discounted. The checkout
preview, the charged order, checkout auto-apply and the Flash Deals panel all agree on what that is,
and the shopper is told the condition wherever a code is advertised.

Issue `#1889`. Builds on `#1872` (Flash Deals, on `staging`, not in production). `#1888`
(selectable tags and worked-out price badges) follows this slice and reuses its wording.

## Why

Today `previewCode` (`lib/repositories/discounts.ts`) narrows a code only by its own promotion's
department or product scope. A store-wide code takes its percentage off the whole basket, including
reduced items and bundle products. On 20 Dec 2026 the owner set the rule: a code does not apply to
products that are already in a promotion. Flash Deals (`#1872`) advertise codes prominently, so
stacking would cost real money as soon as they reach production.

## Owner decisions this spec encodes (20 Dec 2026)

1. **A code skips three kinds of line:**
   - **items with a was-price:** `Product.originalPrice` above `basePrice`;
   - **bundles;**
   - **items in another promotion:** products targeted by a *different* live promotion with its own code.
2. **Bundles are recognised by their multi-buy price.** A bundle is not a basket line:
   - `addBundleToCart` adds each product separately, and `CartItem` keeps no link to the bundle;
   - a bundle's saving comes entirely from its products' multi-buy tiers (`lib/bundle-pricing.ts`, `#1517`).

   So **any line charged below `basePrice × quantity`** is treated as already on offer, whether it came from a bundle or not. Products of a bundle that is the target of another live promotion are also skipped, under rule 1. **No database change.**
3. **A code's own target still counts.** A code whose promotion targets "Rice" is not excluded *as another promotion* on rice lines. The was-price and multi-buy rules still apply to every line, so nothing ever stacks on a reduced price.

## Amendment, 21 Dec 2026 (owner-approved)

Referral codes follow the same rule (owner decision on #1890). The referral offer's own wording promised "£5.00 off an order of £20.00 or more" with no exclusions, which this slice makes untrue. So every place that states the referral offer also states its terms, in the owner's words: "Referral discounts apply to full-price items only. Sale items, multi-buys and bundles are excluded." A second sentence says items in other promotions are excluded and only full-price items count towards the minimum, because those are the other two effects of the rule on a referral code. See R17.

## Scope

- **New pure module `lib/discount-eligibility.ts`.** Given the basket lines (product, quantity and line total), each product's facts, the code's own scope and the other live promotions' targets, it returns each line's verdict and the eligible subtotal. It reads no request context and no database. It is the only place the rules live.
- **`previewCode` loads the facts and calls the module** for `PERCENTAGE` and `FIXED_AMOUNT` codes:
  - the facts are the products' price, was-price and category with its parent, the code's own live promotions, the other live coded promotions, and the bundle constituents of either;
  - `claimCode` already shares `previewCode`, so the charged order follows automatically;
  - both callers pass each line's `quantity`.
- **`FREE_DELIVERY` codes are unchanged.** They take nothing off goods, so there is nothing to stack on.
- **A new refusal reason, `ALREADY_DISCOUNTED`,** for a basket where every in-scope line was skipped by the new rules. It is kept apart from the existing `NO_ELIGIBLE_ITEMS`, which is about the code's own scope, so the shopper is told the real reason.
- **Minimum spend is judged on the eligible subtotal**, as scoped codes already are. The `BELOW_MINIMUM` message gains a sentence saying items already on offer don't count.
- **The checkout success line** names the eligible amount when it is less than the basket: "Code X applied: −£2.45 (on £24.50 of eligible items)."
- **Checkout auto-apply** (`lib/promotions-checkout.ts`) skips a promotion whose code would be refused for this basket, and moves to the next candidate. Today it matches only on product or department.
- **The Flash Deals panel and the carousel** show "Excludes items already on offer and bundles." under any deal whose code is `PERCENTAGE` or `FIXED_AMOUNT`.
- **The panel's "Add £X more to use this deal"** works the gap out from the basket's eligible subtotal for that deal's code, using the same module.
- **Docs:**
  - the staff guide's Promotions section and its "Flash Deals and UK consumer law" sub-section;
  - the Discounts section where it exists;
  - the shopper guide.

## Deliberately excluded

- A per-code "allow stacking" switch. The owner did not ask for one, and it can be added later as a field.
- Remembering which bundle a basket line came from. Rejected by the owner (database change, line-merge rework).
- Loyalty points. Earning and redeeming are unchanged, and points still fill only the headroom the code left (`spendPoints`).
- Store-wide promotions as "another promotion". They would exclude every line from every other code, which is not what the owner described.
- Referral and checkout-recovery codes follow the same rule as staff codes. No special case: the owner's rule names codes, not code types. If the owner wants a recovery incentive to stack, that is a later change.
- Changing the price shown on reduced items, or any multi-buy or bundle pricing.

## Risks

This slice changes checkout amounts. The R25-style test-card matrix from `#1872` is re-run on staging with mixed baskets.

The pure module is unit-tested on every rule. A repository test proves `previewCode` and `claimCode` agree, because they are the same evaluation.

## Open items carried forward

- Production order: `#1871` → `#1880` → `#1872`, with this slice released **with or before** `#1872`. The owner's approval is required for every production step.
