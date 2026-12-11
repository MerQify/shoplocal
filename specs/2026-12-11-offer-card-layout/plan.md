---
id: offer-card-layout
title: "Offer cards: buttons never clipped, equal card heights in rows (plan)"
audience: [dev]
type: spec
status: approved
version: "1.0.0"
updated: 2026-12-11
visibility: internal
summary: Fix the live bundle card whose Buy this offer button is clipped at phone width, make cards in a horizontal row equal height, and present the offer's saving and quantity clearly.
tags: [storefront, ui, bundles, mobile]
related: [design-system]
---

# Offer cards: buttons never clipped, equal card heights in rows (plan)

Issue #1831. The owner reported it from the live site on 11 Dec 2026 (iPhone SE, 375px, Value Bundles on
`/categories`).

## What was measured on live (before)

- At the phone card width (160px), "Buy this offer" was squeezed to 52px wide and 64px tall
  (three lines) beside the price, and the card's `overflow-hidden` clipped up to 9px of it.
- Card heights in one row: bundles 297–418px; New Arrivals 293 / 334 / 352px. Desktop too.

## Causes

1. `BundleCard`'s `<li>` and `ProductCard`'s outer `<div>` carry `h-full`. In the
   `HorizontalScroller` flex track a percentage height on a flex item turns off
   `align-items: stretch`, and with an indefinite track height it resolves as `auto`. Each card is
   therefore its own content height.
2. `BundleCard`'s footer is a `justify-between` row holding the price block and the button in about
   132px of content width.

## Approach

- Drop `h-full` from both wrappers. The track then stretches every card to the tallest, and a
  stretched flex item has a definite height, so `Card`'s own `h-full` fills it. In `ProductGrid`
  (CSS grid) items stretch by default, so grids are unchanged.
- Bundle card, following `ProductCard`'s patterns (design system: reuse before create):
  - price row (offer price, normal price struck through), then a full-width button under it,
    `min-h-tap` below `lg`, one line;
  - the saving as a badge on the photo, in the same style and from the same `savingLabel` helper as
    the product card's markdown badge ("Save £2.00 (10%)"). This is anchoring with the saving read
    first, and it shows as money, not only a percentage;
  - the saving also stays in text under the price, so it is never colour- or image-only;
  - title and tagline clamped to two lines, so long names don't make one card taller;
  - the count above the price shows the total quantity ("4 items" for 4 × chicken), not the number
    of distinct products, which read "1 item" above "4 × Medium Chicken".

## Out of scope

No pricing, cart or data change: the button is the same `addBundleToCart` form and the totals come
from `lib/bundle-pricing.ts` unchanged. No change to `HorizontalScroller` itself.
