# Rewards: per-order rates during festive bonus periods (validation)

Risk-based: this changes how many points every paid order earns, and it adds two tables.
- **Unit tests** prove the rules.
- **A real-database test** proves the bonus-period and example-amount writes are scoped to one store.
- **A preview run** (`npm run preview`, dev database, `demo-store-admin` and `demo-customer`) proves
  the staff flow and what shoppers see.

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1 | Read + DB | The migration only creates two tables, their indexes and foreign keys. It is byte-identical to `prisma migrate diff` from the staging schema, and its timestamp sorts last. After the owner runs `migrate deploy` on dev, the tables exist. |
| R2-R4 | Unit | The rule tests pass, including the exact examples table. |
| R5 | Unit + read | The earn tests pass (62 / 50 / 150). Read: `confirmPayment` passes `bonusDay` from the order's `createdAt` UK day, and no longer calls `windowSpendPence` for earning. |
| R6 | Unit + integration + E2E | The action tests pass. A real-database test adds and removes a period and replaces example amounts for one vendor, without touching another's. On preview as `demo-store-admin`: add "Christmas" (today to today + 14 days), see it listed; a last day before the first day is refused with the exact text; set the amounts to "25, 50, 100" and see them saved; the Tier window field is gone. |
| R7, R8 | Unit + E2E | The card tests pass. On preview, with that period active, the Rewards panel and `/account/loyalty` show the rates, "Christmas bonus on until …", and the table with £25 / £50 / £100 rows (25, 62, 150 points). Removing the period shows the "apply during festive bonus periods" line. No "Current tier" or "Spend £X more" remains. The store name is the dev store's. |
| R9 | Unit | All new tests pass. The diff of existing tests matches the build notes' list. |
| R10 | Read + build | Guides updated and versions bumped. `kms:validate` exits 0, and the docs site builds. |
| R11 | Gates | Every command exits 0. |

## Staging checks

### SC-1: Festive rewards on staging

- **Covers:** #1908
- **Prerequisites:**
  - AFC staging with loyalty on;
  - the store admin account;
  - a customer account;
  - Stripe test card `4242 4242 4242 4242`.
- **Automated tests:** the R9 tests.

1. As the store admin, open `/staff/loyalty`.
   *Expected:* a **Festive bonus periods** section, an **Example order amounts** field, and no
   Tier window field.
2. Add "Christmas" from today to 6 Jan.
   *Expected:* it is listed, and the Rewards panel says "Christmas bonus on until Tue 6 Jan."
3. As the customer, pay a £50-60 goods order with the test card.
   *Expected:* the points earned equal the Silver row for that amount (e.g. £50 → 62).
4. Remove the period, then pay another £50 order.
   *Expected:* it earns the standard 50, and the panel shows "apply during festive bonus periods".
5. Re-add the period if the owner wants it live over Christmas.
   *Expected:* it is listed again.

## Results

Not yet run.
