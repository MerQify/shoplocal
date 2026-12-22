---
id: ending-soon-home-only
title: "Ending Soon tab and panel on the home page only (plan)"
audience: [dev]
type: spec
status: approved
version: "1.0.0"
updated: 2026-12-22
visibility: internal
summary: "#1906: the right-edge Ending Soon tab and panel show only on the home page; the Shop page keeps its Ending Soon row and All deals."
tags: [storefront, promotions, ending-soon]
related: []
---

# Ending Soon tab and panel on the home page only (plan)

Issue `#1906`. Owner request, 22 Dec 2026: "display ending soon only on the landing page".

## Owner decisions (22 Dec)

- **Tab and panel:** the right-edge **Ending Soon** tab and panel show only on the home page (`/`).
- **Shop page:** the Ending Soon **row** and **All deals** on the Shop page (`/categories`) stay.
- **Timing:** ships in **this** release. The staging → main promotion waits for it.

## Why it is small

`lib/promotion-widget-routes.ts` is the only place that decides which pages show the tab
(`isWidgetRoute`) and where it may open by itself (`isAutoExpandRoute`). `PromotionWidget` reads
both and renders nothing, and fetches nothing, on any other page. Narrowing the two functions to
`/` is the whole behaviour change.

Everything else stays the same:
- the once-per-session automatic opening, now on the home page only;
- hiding a deal for the session;
- the `store_promo_widget` cookie;
- the store limit;
- the badges;
- the deal Quick View (#1904).

## Deliberately excluded

- The Shop page's Ending Soon row and All deals.
- The home carousel and its More Deals card.
- Which deals count as Ending Soon.
- The layer order in `specs/design-system.md`, which still applies on the home page.
