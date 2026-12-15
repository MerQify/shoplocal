---
id: loader-zero-unit-label
title: Loaders never write a "£0.00" unit label
audience: [dev]
type: spec
status: approved
version: "1.0.0"
updated: 2026-12-15
visibility: internal
summary: The catalogue loaders and the stock import write an empty unit label, not "£0.00", for a product with no price, so the next import cannot bring back the labels cleared on go-live day.
tags: [catalogue, import, bug]
---

# Plan

Issue #1836, item 1. Item 2 (the optional unit label in the staff form) shipped with #1857. The
owner asked on 15 Dec 2026 for the loose ends to be fixed.

- **`scripts/catalogue-load-price-list.ts`:** `priceLabel` returns `""` for a price of 0 or less.
- **`scripts/import-catalogue-batch.ts`:** the create and update paths write `""` instead of
  `£0.00` when `sellingPricePence` is 0 or less.
- **`lib/stock-import/merge.ts`:** `unitLabelFor` returns `""` for 0 or less. This is defence in
  depth: the stock import already refuses a £0 row (`ZERO_PRICE`).
- **Not done:**
  - **A storefront render guard (item 3).** The data is clean, and with every writer fixed, a
    guard would hide a symptom rather than a cause.
  - **Item 4,** whether the batch loader should write the price as the label at all. That is a
    product decision for the owner.
