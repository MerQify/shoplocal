# A £0.00 price makes the product out of stock: requirements

Tracking issue #1859.

- R1. When the staff product form saves a price of £0.00 (create or update), the stored stock
  tracking is `TRACKED` and the stored stock count is 0, whatever was submitted.
- R2. A price above £0.00 leaves the submitted stock tracking and count unchanged.
- R3. A £0.00 save reports "Product saved." plus a notice saying the product is out of stock
  because it has no price.
- R4. The price field's hint says a £0.00 price makes the product out of stock.
- R5. Nothing else changes:
  - `isActive`, the expected restock date and the low-stock threshold are kept as submitted;
  - the stock change is audited the same way as any other change from the form;
  - the import paths behave as before.
