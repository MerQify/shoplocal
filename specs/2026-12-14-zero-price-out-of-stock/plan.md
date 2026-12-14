---
id: zero-price-out-of-stock
title: A £0.00 price makes the product out of stock
audience: [dev]
type: spec
status: approved
version: "1.0.0"
updated: 2026-12-14
visibility: internal
summary: When the staff product form saves a £0.00 price, store the stock as Tracked with a count of 0 so the product cannot be bought, and tell staff why.
tags: [staff, catalogue, products, stock]
---

# Plan

Issue #1859. The owner named the scope on 14 Dec 2026 after checking #1857 on staging.

- **`lib/catalogue-form.ts`:** `parseProductForm` forces `stockMode: "TRACKED"` and `quantity: 0`
  when `basePrice` is 0. The rule lives in the parser, the one place every staff form save (create
  and update) goes through. The repository then writes the stock and its audit row as usual.
- **`features/admin/catalogue.ts`:** a saved £0.00 product returns a notice, and
  `CatalogueFormState` gains an optional `notice`.
- **`components/staff/ProductForm.tsx`:** the saved banner shows the notice, and the price field
  gets a hint.
- **Imports are already safe, so they are unchanged:**
  - the stock import refuses a £0 row (`ZERO_PRICE`);
  - the catalogue import puts it into `NEEDS_REVIEW`.
- **Docs:** the staff guide.
