# Loaders never write a "£0.00" unit label: validation

Tracking issue #1836.

- [x] R1: `tests/catalogue-load-price-list.test.ts`. `priceLabel(0, …)` is `""`, and £5.00 and
  £7.40 / kg are unchanged.
- [x] R2: `tests/loader-zero-unit-label.test.ts`. `batchUnitLabel(0)` and `batchUnitLabel(-1)` are
  `""`, and `batchUnitLabel(249)` is `£2.49`.
- [x] R3: the same file. `unitLabelFor(0)` is `""`, and `unitLabelFor(99)` is `£0.99`.
- [x] R4: the stock-import, safeguard and batch-2 suites pass unmodified.
- [x] **Shown to fail against the old code:** with the source reverted, the 4 tests that depend on
  the fix fail.

## Result

Validated in the session that built it, so not independent.

## Staging check

None needed. The scripts run by hand against a chosen database, and nothing in the deployed app
changes for a priced product. The stock import already refuses a £0 row.
