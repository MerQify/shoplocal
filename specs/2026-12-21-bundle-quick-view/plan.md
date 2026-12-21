---
id: bundle-quick-view
title: "Value Bundles: Quick View consistent with product cards (plan)"
audience: [dev]
type: spec
status: approved
version: "1.0.0"
updated: 2026-12-21
visibility: internal
summary: "#1897: bundle cards get the product cards' Quick View - desktop hover button, mobile eye icon, name click - opening the same drawer with the bundle's items, price, saving, add-to-basket and a link to the full bundle page."
tags: [bundles, storefront, quick-view, accessibility]
related: []
---

# Value Bundles: Quick View consistent with product cards (plan)

## Why

The owner reported on 21 Dec 2026 that Quick View on Value Bundles "behaves differently" from the
rest of the site.

**Product cards** (`components/product/ProductCard.tsx`) open the Quick View drawer
(`components/product/QuickViewDrawer.tsx`) three ways:
- a hover "Quick View" button on desktop;
- an always-visible eye icon on phones;
- a click on the name.

**Bundle cards** (`components/bundle/BundleCard.tsx`) have no Quick View. Their name goes straight
to `/bundles/<slug>`.

## Owner decisions (21 Dec 2026, `#1897`)

- The proposal was approved as written on the issue.
- It ships in the pending production release, as its own slice, merged to staging after `#1896`.

## Scope

- **The Quick View context** gains a bundle mode: `openBundleQuickView(bundle)`. One drawer is open at
  a time, so opening a product closes the bundle view, and the reverse.
- **The drawer** keeps its shell: the overlay, header, close button, Escape, focus trap, focus
  return, and closing when the route changes. In bundle mode it renders a `BundleQuickViewContent`
  body from data the card already holds, so there is no fetch and no new endpoint.
- **`BundleCard`** gains the product card's three triggers, through a small client component
  (`BundleQuickViewTrigger`). The card itself stays a server component, and its add-to-basket form
  is unchanged.
- **The staff and shopper guides** each get a sentence, plus a CHANGELOG entry.

## Deliberately excluded

- **Reviews, favourites and attribute chips in the bundle view.** Bundles have none.
- **Product Quick View itself,** bundle pricing, and the `/bundles/<slug>` page layout.
- **Quick View on the bundle's own page.** It is absent there, matching the product page
  (`linkToPage={false}`).

## Risks

- **The shared drawer.** A regression in it would break product Quick View too. The product path
  must stay byte-for-byte in behaviour: the existing Quick View tests keep passing unchanged.
- **The drawer's add-to-basket.** It must use the same `addBundleToCart` action and the same label
  rule as the card, so the two can't disagree on price or wording.
