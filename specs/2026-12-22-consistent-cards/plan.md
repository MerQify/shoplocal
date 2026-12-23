---
id: consistent-cards
title: "Consistent shopper cards: deals use the product card shell and Quick View (plan)"
audience: [dev]
type: spec
status: approved
version: "1.0.0"
updated: 2026-12-22
visibility: internal
summary: "#1904: the Shop page's deal cards and the Ending Soon panel's deals get the product card's shell, 4:3 picture box (fitted), essentials-only text and the same three Quick View triggers, opening QuickViewDrawer in a new deal mode."
tags: [storefront, cards, quick-view, promotions, consistency]
related: []
---

# Consistent shopper cards: deals use the product card shell and Quick View (plan)

Issue `#1904`. The owner requested it on 22 Dec 2026 and approved the proposal the same day.

> **Principle:** consistency over reinvention. Reuse established patterns wherever possible.

## Why

Shoppers see three kinds of offer card, and only two behave alike.

**Product cards** (`components/product/ProductCard.tsx`) and **bundle cards**
(`components/bundle/BundleCard.tsx`, `#1897`) share:
- the `Card variant="product"` shell (`.skew-card`);
- a 4:3 picture box;
- three Quick View triggers: a hover "Quick View" button, a 44px mobile eye button, and a plain
  click on the title. They open `QuickViewDrawer`.

**Deal cards** (`components/promotions/DealCard.tsx`), on the Shop page's Ending Soon row and in All
deals:
- are a different flat card;
- have a 128px letterboxed picture strip, or none;
- print every line, including the terms note and "Add £X more";
- have no Quick View, only the promotion's link.

The Ending Soon panel (`components/promotions/PromotionWidget.tsx`) has a third layout, also with no
Quick View. The owner's screenshot of `/categories` shows the result: deal cards of different
heights, narrow pictures in wide boxes, and buttons in different places.

## Owner decisions (22 Dec)

- **Scope:**
  - the shopper deal cards (Ending Soon row, All deals);
  - the Ending Soon panel's deals;
  - **not** staff panel cards, home carousel slides, department tiles or customer reviews.
- **Pictures:** the same 4:3 box as products, **fitted (`object-contain`), never cropped**, because
  deal pictures often carry text.
- **Buttons:** keep the staff-set wording ("Shop Deal", "See my rewards"), with one style, size and
  position everywhere.
- **Timing:** ships in **this** release. The staging → main promotion waits for it.

## Approach

### Deal card

`DealCard` becomes a client component built like `BundleCard`:

- **Shell:** `Card variant="product"` inside a `.skew-card-wrap` wrapper.
- **Picture:** the product card's 4:3 box with `object-contain`, or a `ticket-percent` medallion
  when there is no picture. The box is always there, so cards line up.
- **Body, essentials only:**
  - badges;
  - the title, clamped to 2 lines;
  - the summary, clamped to 2 lines;
  - the end date where there is one;
  - the button, in the product card's add-control position: full width at the bottom, `min-h-tap`
    below `lg`.
- **Quick View triggers:** the same three as products and bundles.

The terms note and "Add £X more" move to Quick View.

### Quick View deal mode

The context gains `DealQuickViewData` and `openDealQuickView`, mirroring #1897's bundle mode.
`QuickViewDrawer` renders `DealQuickViewContent` for a deal. It makes no fetch and shows:

- the picture, fitted;
- the badges;
- the title and the full summary;
- the end date;
- "Add £X more";
- the terms note;
- the staff-worded button.

### Ending Soon panel

The panel's deal keeps its compact layout, swipe, "Hide this deal" and the Escape behaviour. It
gains the eye button and a title click that open the same deal Quick View. The panel's button takes
the shared button style.

### Grids

- **All deals** renders through `ProductGrid` with the store's density, like every product listing,
  instead of its own 1/2/3-column grid.
- **The Ending Soon row** keeps `HorizontalScroller`, with the product rows' item width.

## Deliberately excluded

- Staff panel cards.
- The home carousel slides, including the More Deals card.
- Department tiles, and customer reviews.
- What a deal links to, and which deals appear.
- Any data or migration change.
- The product card's Ctrl-click gap (`#1900`): deal cards follow the bundle card, which leaves
  modified clicks alone.
