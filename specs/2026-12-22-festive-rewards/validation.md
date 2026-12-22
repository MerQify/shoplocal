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
   *Expected:* it is listed, and the Rewards panel says "Christmas bonus on until Wed 6 Jan."
3. As the customer, pay a £50-60 goods order with the test card.
   *Expected:* the points earned equal the Silver row for that amount (e.g. £50 → 62).
4. Remove the period, then pay another £50 order.
   *Expected:* it earns the standard 50, and the panel shows "apply during festive bonus periods".
5. Re-add the period if the owner wants it live over Christmas.
   *Expected:* it is listed again.

## Results

### Run 1 — 22 Dec 2026 — PASS (not independent), branch at `37d2060e`

Same session as the spec and the build (Opus 5.5), under the owner's in-session rule — **not
independent**. Dev database `ep-withered-wildflower` with the migration applied by the owner.

**Gates:** lint, `format:check`, `tsc --noEmit` 0. `vitest --maxWorkers=4`: 570 files / 8,080 tests
passed, 3 skipped — run alone. (A run beside the preview build had one 5-second timeout in the
unrelated `purchasability-single-source` source scan; it passed alone and in the clean full run —
the load flake `CLAUDE.md` describes.) `npm run build` 0 + iOS 15.4 postbuild (195 files);
`kms:validate`, `kms:check-generated` and the `kms/site-internal` build 0 (after wrapping
`plan.md`'s bare placeholders, which had failed it).

| Req | Result | Evidence |
| --- | --- | --- |
| R1 | PASS | Migration = two `CREATE TABLE`s, their index, unique index and two foreign keys — byte-identical to `prisma migrate diff` from the staging schema; timestamp `20261222140000` sorts last. `migrate deploy` on dev applied only it. |
| R2–R4 | PASS | Rule tests: inclusive day edges, the per-order multiplier on and off a bonus day, the exact 7-row table (25/49/62/93/150/225/300 points), defaults, de-dup and the store's own rate/value. |
| R5 | PASS | `earnPoints` tests: £50 bonus day → 62 (ledger `SILVER`, 12500), £50 other day → 50 (`tierKey` null, 10000), £100 bonus → 150. Read: `confirmPayment` uses `calendarDayInZone(order.createdAt)` and `listBonusPeriods`; no `windowSpendPence` in the earn path. |
| R6 | PASS | Action/parse tests (exact messages; non-admin refused on all three, nothing written). **Real DB** (`tests/festive-rewards.integration.test.ts`, `PrismaNeon`, against dev): a period added and listed for Aheed only; SriMart's id removed nothing; Aheed's removed it; amounts replaced for Aheed only; restored. **Preview** as `demo-store-admin`: the page shows Festive bonus periods ("No bonus periods set, so tier rates are off."), Example order amounts pre-filled "25, 49, 50, 75, 100, 150, 200", and no Tier window field; a last day before the first → "The first day must be on or before the last day."; "Christmas" 22 Dec – 5 Jan saved and listed "Christmas: Tue, 22 Dec 2026 to Tue, 5 Jan 2027"; amounts "25, 50, 100" saved; Remove worked. |
| R7, R8 | PASS | Card tests pass (copy, no emoji, active and inactive status with the next period, table). `/api/rewards` signed out carries `rates` (Silver £50 ×1.25, Gold £100 ×1.5) and no `tier`. `/account/loyalty` as `demo-customer`: "Earn reward points every time you shop at Aheed Food Centre." · Standard / Silver / Gold rows · "100 points = £1.00 off your next shop!" · "Christmas bonus on until Tue 5 Jan." · table £25 Standard 25 £0.25 / £50 Silver 62 £0.62 / £100 Gold 150 £1.50. After Remove: "Silver and Gold rates apply during festive bonus periods." and the caption "(during a festive bonus period)". "Current tier", "Tier rate" and "more in the next" are absent. At 360/390 px the card and table fit (scroll width = viewport). |
| R9 | PASS | New tests pass; the existing-test changes are exactly the build notes' list. |
| R10 | PASS | Store-admin guide 2.34.0, shopper guide 1.21.0; `kms:validate` 0; docs site builds. |
| R11 | PASS | As above. |

**Not verified:** a real paid order earning the festive bonus end to end (`confirmPayment` needs the
Stripe webhook, unreachable on preview — `earnPoints` is unit-tested; staging SC-1 step 3); the Rewards
panel's rendering in a real browser (its data and the shared card were checked); a real phone. Dev data
restored: the Aheed store has no periods and no example amounts again.
