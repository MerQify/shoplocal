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

Not yet run.
