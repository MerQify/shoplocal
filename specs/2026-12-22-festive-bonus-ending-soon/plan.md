---
id: festive-bonus-ending-soon
title: "Festive bonus in Ending Soon, and tier rates shown only while a bonus runs (plan)"
audience: [dev]
type: spec
status: approved
version: "1.0.0"
updated: 2026-12-22
visibility: internal
summary: "#1910: while a festive bonus period runs, a bonus card leads the home page's Ending Soon panel and the Shop page's Ending Soon row, on top of the deal limit; outside a bonus, the rewards card shows the Standard rate only."
tags: [loyalty, rewards, promotions, storefront]
related: []
---

# Festive bonus in Ending Soon, and tier rates shown only while a bonus runs (plan)

Issue `#1910`. The owner asked on 22 Dec 2026 to "show the festive bonus on the Flash deals" (Flash
Deals became **Ending Soon** in `#1896`), and approved the proposal the same day. Before the spec
was written, the owner added that the rewards card should show Silver and Gold only while the bonus
is on. It builds on `#1908`'s festive bonus periods.

## Owner decisions (22 Dec)

- **Where:** a bonus card in the home page's Ending Soon panel **and** in the Shop page's Ending
  Soon row.
- **Content:** the store's own tier rates and the bonus end date, the same countdown badge as a
  deal, and a **See rewards** button that opens the Rewards panel. Every figure comes from
  settings.
- **Deal limit:** the card is extra. It never takes one of the store's Ending Soon slots.
- **Off-season rewards card:** Standard only. The Silver and Gold rows and the examples table are
  hidden. A line says the bonus rates return during festive periods, with the next period's dates
  when one is set.
- **Timing:** joins the current staging → production promotion. No migration.

## What changes

### The bonus card

It shows only while all of these hold: loyalty is on, the store has at least one tier with a
multiplier above 1×, and today (UK) falls inside one of its bonus periods. When several periods
overlap, it uses the one that ends latest, as the rewards card already does (`activeBonusPeriod`).

- **Heading:** "`<Period name>` bonus".
- **One line per tier**, lowest threshold first: "`<Tier>`: `<rate>` points per £1 on orders of
  `<threshold>` or more."
- **"Ends `<Wed 6 Jan>`".**
- **Countdown badge:** the existing Ending Soon badges, counted to the end of the period's last UK
  day. "Flash Deal!" is never used, because a bonus period is not a short flash sale. With more than
  14 days left there is no badge.
- **A See rewards button.**

### Where it shows

- **Panel:** the card comes first, before the deals.
  - It counts in the tab's number and in "Deal X of N".
  - With no deals, the tab and panel still appear for the card alone, and still open once by
    themselves in a new session.
  - Shoppers can hide the card for the session ("Hide this bonus"). It comes back if an admin
    changes the period, its dates or the rates.
  - See rewards closes the panel and opens the Rewards panel.
- **Shop row:** the card comes first, in the same shell and size as a deal card. As with deals, it
  has no hide button.

### Rewards card (Rewards panel and `/account/loyalty`)

- **When the store has tiers and no bonus is on:**
  - shown: the Standard row, the point value, and "`<Silver and Gold>` bonus rates return during
    festive periods." plus "Next: …" when a period is set;
  - hidden: the tier rows and the examples table.
- **During a bonus:** unchanged from `#1908`.
- **A store with no tiers:** unchanged from `#1908`.

## Deliberately excluded

- Showing a bonus before it starts, beyond the existing "Next: …" line.
- A banner anywhere else.
- A staff switch for the card separate from the period (removing the period hides the card).
- Quick View for the bonus card.
- Changing deal behaviour or the deal limit.
