---
id: referral-offer-settings
title: "Referral offer editable by store admins (plan)"
audience: [dev]
type: spec
status: approved
version: "1.0.0"
updated: 2026-12-22
visibility: internal
summary: "#1902: a store admin sets the referral discount, the friend's minimum order and the referrer's bonus points on /staff/loyalty; saving also updates every referral code the store's customers already hold."
tags: [loyalty, referrals, discounts, staff]
related: []
---

# Referral offer editable by store admins (plan)

Issue `#1902`. The owner requested it on 22 Dec 2026, approved the proposal the same day, and
decided:

- all three values are editable per store;
- only store admins can change them;
- a change also updates the codes customers already hold;
- the suggested limits;
- a discount bigger than the minimum order is refused.

The slice ships to production with the current staging release.

## Why

`lib/referrals.ts` fixes the referral offer for every store:

| Value | Constant | Today |
| --- | --- | --- |
| Friend's discount | `REFERRAL_DISCOUNT_PENCE` | £5 off |
| Friend's minimum order | `MIN_REFERRAL_ORDER_PENCE` | £20, full-price items only (#1889) |
| Referrer's bonus | `REFERRAL_REWARD_POINTS` | 100 points |

A store can't change any of them. The discount and the minimum are copied onto each referral code
(`DiscountCode.value`, `minSubtotalPence`) when `getOrCreateReferralCode` first creates it. The
bonus is read at payment time in `lib/repositories/orders.ts`. The Rewards panel, the account
loyalty page, the referral card, the share messages and `referralTerms()` all print the constants.

## Approach

### Store the offer

Three `VendorConfig` columns hold the offer, with today's values as defaults:
- `referralDiscountPence` (default 500);
- `referralMinOrderPence` (default 2000);
- `referralRewardPoints` (default 100).

The migration only adds them, so nothing changes for any store until an admin saves new values. It
is hand-authored, because `migrate dev` refuses on dev (#895).

### Change it

`/staff/loyalty` (already ADMIN-only) gets a separate **Referral offer** form with its own server
action, `saveReferralOffer`. It sits apart from the loyalty settings form, like the tier
create/delete actions, so it can report its own result. The action:

- checks `requireVendorRole("ADMIN")` itself;
- validates the three fields against these limits:

| Field | Limit |
| --- | --- |
| Discount | whole pounds and pence, £1.00-£20.00 |
| Minimum order | £0.00-£100.00, and not lower than the discount |
| Bonus | 0-1,000 points |

- in one WebSocket transaction, writes the three values and sets `value` and `minSubtotalPence` on
  **every referral code of that store**: codes with `referrerUserId` set, whether active or not.

Because the discount must be at least £1 and can't exceed the minimum, the minimum is at least £1 in
practice. The form says this in its error message.

### Read it everywhere

A repository read, `getReferralOffer(db, vendorId)`, falls back to the constants when the store has
no `VendorConfig` row. It feeds:

- new referral codes;
- the referrer's bonus, read inside the payment transaction. A bonus of 0 awards nothing;
- `getReferralStats` and the Rewards data: the panel, the account loyalty page, and the share text;
- `ReferralCard` and `WaysToEarnAccordion`, which take the minimum as a prop instead of importing
  the constant.

The constants remain only as these defaults.

## Orders in flight

- An order placed before a change keeps the discount it was charged.
- A checkout under way when the admin saves is charged the code's value at the moment the order is
  placed. Checkout already re-reads the code inside `placeOrder`.
- The bonus is whatever is set when the friend's order is paid.

## Deliberately excluded

- Per-customer amounts, and changing "one use per friend" (`maxPerCustomer: 1`).
- The #1889 full-price-only rule. The referral code stays a `FIXED_AMOUNT` code.
- A history of past values: the staff audit log is not extended.
- Switching referrals off without switching loyalty off. Loyalty off still turns referrals off,
  as today.
