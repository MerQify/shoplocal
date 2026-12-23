---
id: see-rewards-link
title: "Ending Soon bonus card: See rewards opens /account/loyalty (plan)"
audience: [dev]
type: spec
status: approved
version: "1.0.0"
updated: 2026-12-23
visibility: internal
summary: "#1915: the festive bonus card's See rewards, in the home Ending Soon panel and the Shop page's Ending Soon row, links to /account/loyalty instead of opening the Rewards side panel; the #1910 open-rewards event is removed."
tags: [loyalty, rewards, promotions, storefront]
related: []
---

# Ending Soon bonus card: See rewards opens /account/loyalty (plan)

Issue `#1915`. Owner request, 23 Dec 2026, on staging after `#1913`: the bonus card's **See
rewards** should take shoppers to `/account/loyalty`. The request is the approved scope (a small
change to a slice already in this release). It joins the current staging → production release.

## What changes

- **Panel** (`PromotionWidget`) and **Shop row** (`FestiveBonusDealCard`): See rewards becomes a
  link to `/account/loyalty`, styled exactly as today (`DEAL_BUTTON_CLASSES`). Signed-out shoppers
  reach sign-in through that page's existing redirect; with loyalty off there is no card at all.
- The staff preview's card (`interactive={false}`) stays a non-link.
- `#1910`'s open-rewards event (`lib/rewards-events.ts` and `RewardsLauncher`'s listener) has no
  caller left and is removed.
- Guides: "See rewards opens the Rewards panel" becomes "opens your Loyalty & Rewards page".

## Deliberately excluded

- Changing the button's label, or `/account/loyalty` itself (including where sign-in returns to).
