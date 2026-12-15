# Loaders never write a "£0.00" unit label: requirements

Tracking issue #1836.

- R1. `priceLabel(pence, unit)` returns `""` when `pence` is 0 or less, and is unchanged otherwise:
  - `£5.00` for each;
  - `£7.40 / kg` for kg.
- R2. `import-catalogue-batch.ts` writes `""` as the unit label of a product it creates or updates
  with a selling price of 0 or less. A priced product keeps today's `£x.xx` label.
- R3. The stock import's `unitLabelFor(pence)` returns `""` for 0 or less, and is unchanged for a
  positive price.
- R4. No other import behaviour changes.
