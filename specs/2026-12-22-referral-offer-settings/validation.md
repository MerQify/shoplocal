# Referral offer editable by store admins (validation)

Risk-based: this changes what checkout takes off and what points are awarded, and it adds a
migration.
- **Unit tests** prove the validation and the copy.
- **A real-database test** on `getPrismaWs()` proves the transaction and its scope.
- **A preview run** (`npm run preview`, dev database) proves the admin flow and that a changed
  code is what checkout charges.

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1 | Read + DB | The migration SQL holds three `ADD COLUMN` lines with defaults 500, 2000 and 100, and nothing else. Its timestamp sorts after the last folder on `origin/staging`. `git diff origin/staging -- prisma/schema.prisma` shows only the three columns. After the owner runs `migrate deploy` on dev, `npx prisma migrate status` against dev is clean. |
| R2 | Integration | The R9 `setReferralOffer` test passes against dev on the WebSocket client: the store's codes changed, a non-referral code and another vendor's referral code did not, `codesUpdated` matches, and an unknown vendor gives `NO_CONFIG`. `tests/repository-purity.test.ts` and `tests/repository-client-injection.test.ts` pass. |
| R3 | Unit | The R9 `parseReferralOffer` tests pass, including £1.00/£20.00, £0.99/£20.01, a minimum of £100.00/£100.01, points 0/1000/1001/-1/2.5, a discount equal to the minimum (accepted) and one above it (refused with the exact message). |
| R4 | Unit + E2E | The R9 action tests pass. `features/admin/referral-offer.ts` exports only async functions. On preview, as the dev store admin, saving £3.00 / £15.00 / 50 shows `Saved. N referral code(s) updated.` |
| R5 | E2E | On preview `/staff/loyalty`: the Referral offer section shows £5.00, £20.00 and 100 before the save, and the saved values after a reload. A discount of £10 with a minimum of £5 shows `The discount can't be more than the minimum order.`, keeps the typed values, and changes nothing (read back with a query). |
| R6 | Integration | After the R4 save, a newly created referral code for a dev customer without one has `value` 300 and `minSubtotalPence` 1500 (read back with a query). |
| R7 | Unit | The R9 bonus tests pass. Read: the award uses the transaction client and the 0 guard. |
| R8 | Unit + E2E | `grep -rn "MIN_REFERRAL_ORDER_PENCE\|REFERRAL_REWARD_POINTS" components app` prints nothing. On preview after the R4 save, the Rewards panel's referral card reads £3.00 off an order of £15.00, 50 points, and the terms say £15.00. Applying an existing referral code at checkout on a basket of £15.00+ of full-price items takes off £3.00. Afterwards restore £5.00 / £20.00 / 100 and confirm the codes read back 500 / 2000. |
| R9 | Unit | `npx vitest run` on the new test files passes. |
| R10 | Read + build | The guide text is present and its version is bumped. The shopper guide's referral bullet has no `£5`/`£20`. `kms:validate` exits 0, and the `kms/site-internal` build passes. |
| R11 | Read | `git diff origin/staging -- CHANGELOG.md` shows the entry. |
| R12 | Gates | Every command exits 0. |

## Staging checks

### SC-1: Referral offer on staging

- **Covers:** #1902
- **Prerequisites:**
  - the store admin account for aheed-staging (password from the owner);
  - a customer account with a referral code (any signed-in customer who has opened the Rewards
    panel);
  - loyalty switched on for the store.
- **Automated tests:** the R9 tests.

1. As the store admin, open `/staff/loyalty`.
   *Expected:* a **Referral offer** section showing £5.00, £20.00 and 100.
2. Enter a discount of £10.00 and a minimum of £5.00, then Save.
   *Expected:* `The discount can't be more than the minimum order.` and nothing saved.
3. Enter £3.00, £15.00 and 50, then Save.
   *Expected:* `Saved. N referral code(s) updated.`, where N is at least 1.
4. As the customer, open the Rewards panel.
   *Expected:* the referral card says £3.00 off an order of £15.00 and 50 points, and the terms
   say £15.00.
5. Put the settings back to £5.00, £20.00 and 100.
   *Expected:* `Saved.` again, and the customer's card shows £5.00, £20.00 and 100 after a reload.

## Results

### Run 1: 22 Dec 2026, PASS (not independent)

**Context:** this run was in the same session that wrote the spec and the build, on Opus 5.5,
under the owner's rule for validating in-session below 60% context. It is not an independent
check.
- **Code:** branch `feature/1902-referral-offer-settings` at `4e6e431b`.
- **Database:** dev (`ep-withered-wildflower`, migration applied by the owner on 22 Dec).
- **Preview:** driven with `curl` as `demo-store-admin` (a store admin) and `demo-customer`.
  Passwords were read from `.dev.vars` by the shell and never printed.

| Req | Result | Evidence |
| --- | --- | --- |
| R1 | PASS | The migration has three `ADD COLUMN`s, defaults 500/2000/100, byte-identical to `prisma migrate diff` from the staging schema. Its timestamp `20261222120000` sorts after `20261221120000_ending_soon_max_deals`, the last on `origin/staging`. The schema diff is the three columns only. `migrate deploy` on dev applied only this migration. |
| R2 | PASS | `tests/referral-offer.integration.test.ts` against dev on `PrismaNeon` passed. The Aheed store's referral codes changed; its non-referral code and SriMart's referral codes did not. `codesUpdated` matched, an unknown vendor gave `NO_CONFIG`, and the test restored everything. The repository purity and client-injection tests pass. |
| R3 | PASS | The parse tests pass, covering every edge in the row. A minimum below £1 is refused with the discount-above-minimum message (see build notes). |
| R4 | PASS | Action tests pass; `features/admin/referral-offer.ts` exports one async function. **Preview:** saving £3.00 / £15.00 / 50 returned `saved: true`, `codesUpdated: 4` and "Saved.". |
| R5 | PASS | `/staff/loyalty` rendered a Referral offer section with 5.00 / 20.00 / 100 before, and 3.00 / 15.00 / 50 after a reload. Posting £10 / £5 returned "The discount can't be more than the minimum order." with `saved: false`; a query showed nothing changed. Keeping the typed values is by controlled inputs (read), not seen in a browser. |
| R6 | PASS | After the save, `demo-customer`, who had no code, opened `/api/rewards`, which created `REF-AKXCAMN9` with `value` 300 and `minSubtotalPence` 1500. All four existing codes read 300/1500, including the inactive one. |
| R7 | PASS | Bonus tests pass (250 awards 250, 0 awards nothing, no row gives 100). Read: `confirmPayment` calls `awardStoreReferralBonus(tx, …)` after the unchanged loyalty-off and self-referral gate. |
| R8 | PASS | The `grep` prints nothing. `/api/rewards` returned `discountOffPence` 300, `minOrderPence` 1500, `rewardPoints` 50. `/account/loyalty` rendered "Share this URL to give a friend £3.00 off an order of £15.00 or more. Each friend can use it once, and you earn 50 bonus points when their order is confirmed." and the terms say "£15.00 minimum". With an existing code (`REF-7GVWXGCF`) as the customer, `previewCode`, which is checkout's Apply and `placeOrder`'s claim, gave −300p on 18 × MORINGA (£16.02) and `BELOW_MINIMUM` on 15 × (£13.35). The offer was then restored to £5 / £20 / 100 through the form ("Saved", 5 codes), and every code read back 500/2000. |
| R9 | PASS | The new test files pass (`referral-offer`, `referral-offer-copy`, and the integration test above). |
| R10 | PASS | The store-admin guide is 2.33.0 with the Referral offer paragraph, and the client help reference is 1.1.0. The shopper guide's referral bullet has no `£5`/`£20` (unchanged). `kms:validate` exits 0, and the `kms/site-internal` build passes. |
| R11 | PASS | The `[Unreleased]` entry names `#1902` and the migration. |
| R12 | PASS | All exit 0: lint, `format:check`, `tsc --noEmit`, `vitest --maxWorkers=4` (568 files, 8,033 tests passed, 2 skipped) and `npm run build` (iOS 15.4 postbuild, 194 files). |

**Not verified:**
- the form and the Rewards panel in a real browser (checked by rendered HTML and API responses);
- a paid order awarding the store's bonus end to end (unit-tested only);
- SC-1 on staging, which runs after the merge.

**Left on dev:** `demo-customer` now owns referral code `REF-AKXCAMN9`, at the default
500/2000.
