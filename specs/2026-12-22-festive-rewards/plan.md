---
id: festive-rewards
title: "Rewards: per-order Silver/Gold rates during admin-set festive bonus periods (plan)"
audience: [dev]
type: spec
status: approved
version: "1.0.0"
updated: 2026-12-22
visibility: internal
summary: "#1908: tiers are chosen by each order's own eligible spend and apply only to orders placed inside an admin-set festive bonus period; shoppers see the rates, the bonus status and a worked-examples table built from the store's own configurable values."
tags: [loyalty, rewards, staff, storefront]
related: []
---

# Rewards: per-order Silver/Gold rates during festive bonus periods (plan)

Issue `#1908`. The owner requested it on 22 Dec 2026 and approved it the same day, adding "values
should be configurable".

## The owner's offer

> Sign in and earn reward points every time you shop. **Standard:** 1 point per £1. **Silver:**
> spend £50 or more in a single order and earn 1.25 points per £1. **Gold:** £100 or more in a
> single order, 1.5 points per £1. 100 points = £1 off your next shop. The bonus is active only for
> festive seasons like Christmas. A table of worked examples.

## Owner decisions (22 Dec)

- **Festive seasons:** store admins add named bonus periods (a name, a first day and a last day) on
  `/staff/loyalty`, as many as they like.
- **Rounding:** whole points, rounded down, as today. A £50 Silver order earns **62**.
- **Outside a bonus period:** everyone earns the standard rate.
- **Values are configurable.** Every figure shoppers read comes from the store's settings:
  - the standard rate (`pointsPerPoundEarned`);
  - the tier names, order thresholds and multipliers (the existing `VendorLoyaltyTier` rows,
    which admins already edit, add and delete);
  - the point value (`pencePerPointRedeemed`);
  - the bonus periods (new);
  - **the order amounts in the worked-examples table** (new; today's £25, £49, £50, £75, £100,
    £150 and £200 are the defaults).
- **Timing:** ships in **this** release. The staging → main promotion waits for it. It adds tables,
  so the staging merge needs the owner's approval.

## What changes

### Earning (`confirmPayment` → `earnPoints`)

- **Before:** the tier came from the customer's spend over a rolling `tierWindowDays` window, and its
  multiplier applied all year.
- **Now:** the tier is chosen by **this order's own eligible spend**, which is unchanged: goods after
  discounts, excluding delivery. Its multiplier applies only when the order was **placed** on a day
  inside one of the store's bonus periods (UK calendar days, inclusive). Otherwise the multiplier
  is 1×. Points are still whole pounds × rate × multiplier, rounded down, awarded at payment.
  Balances and points already earned are unchanged.

`tierWindowDays` stops deciding anything. The column stays, because the migration is additive; the
staff field is removed.

### Staff (`/staff/loyalty`, store admins only)

- A **Festive bonus periods** section lists the periods (name and dates), with an add form and a
  remove button each.
- An **Example order amounts** field in the Tiers section takes a comma-separated list of pounds.
- The **Tier window (days)** field is removed.

### Shoppers (Rewards panel, `/account/loyalty`)

A shared `LoyaltyRatesCard` replaces the personal tier line and the next-tier progress. It shows:

- the header: `Sign in and earn reward points every time you shop at <store name>.` (signed out),
  or `Earn reward points every time you shop at <store name>.` (signed in);
- **Standard** and each tier as a coloured badge with its order threshold and rate;
- "100 points = £X off your next shop!", from the point value;
- the bonus status: `<Name> bonus on until <last day>.` while a period runs; otherwise "Silver and
  Gold rates apply during festive bonus periods." with the next period's dates when one is set;
- the **worked examples** table, built from the example amounts, the store's rates and its point
  value. The tiers in the table are as they are **during** a bonus period.

The store name comes from its settings: "Aheed Food Centre" today, so the future "Aheed Super
Store" rebrand switches it everywhere at once.

## Deliberately excluded

- Fractional points.
- Changing the redemption value.
- Per-product rates.
- Editing the store's "Aheed Rewards" promotion text, which is staff content; it still says "in 30
  days" and staff should update it.
- Dropping `tierWindowDays`, which would be a destructive migration.
- Showing points earned per order in the basket or checkout.
