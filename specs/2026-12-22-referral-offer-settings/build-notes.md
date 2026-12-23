# Referral offer editable by store admins (build notes)

Issue `#1902`.
- **Where:** worktree `E:\GitRepositories\shoplocal-wt-1889` (its own `node_modules`, not a
  junction), branch `feature/1902-referral-offer-settings`, off `docs/1897-post-ship`, which is
  `origin/staging` `0d27844b` plus the #1897 post-ship docs carried forward.
- **Commits:** spec `0f78f21e`, build `cd7ced4a`.
- **Dev database:** the owner applied the migration on 22 Dec with `migrate deploy`
  (`ep-withered-wildflower`, only `20261222120000_referral_offer_settings`).
- **Release:** the owner decided on 22 Dec that this slice is promoted to production **together
  with** everything already on staging (#1871, #1872/#1876, #1889, #1891, #1893, #1894, #1896,
  #1897). The staging merge carries a migration, so it needs the owner's explicit approval.

## What changed and why

- **Schema:**
  - `VendorConfig.referralDiscountPence` (500), `referralMinOrderPence` (2000) and
    `referralRewardPoints` (100).
  - The migration is hand-authored (#895). Its DDL is byte-identical to
    `prisma migrate diff --from-schema-datamodel <origin/staging schema> --to-schema-datamodel
    prisma/schema.prisma --script`.
- **`lib/referrals.ts`:**
  - `ReferralOffer` and `DEFAULT_REFERRAL_OFFER` are now here, built from the three old constants,
    which remain only as defaults.
  - `buildShareLinks` gains a required `minOrderPence` (4th argument), used in the share message
    and the email's `referralTerms`.
- **`lib/repositories/referral-offer.ts`:**
  - `getReferralOffer(db, vendorId)` returns the defaults when there is no settings row.
  - `setReferralOffer(prismaWs, vendorId, offer)`, in one `$transaction`:
    `vendorConfig.updateMany({ where: { vendorId } })`, where a count of 0 gives `NO_CONFIG`, then
    `discountCode.updateMany({ where: { vendorId, referrerUserId: { not: null } } })`.
  - `awardStoreReferralBonus(tx, vendorId, referrerUserId)`: reads the store's points on the
    transaction client; 0 awards nothing.
- **`lib/referral-offer-service.ts`:** the request-scoped facade; the save uses `getPrismaWs()`.
- **`lib/referral-offer-settings.ts`** (plain module):
  - `parseReferralOffer` and the exact error strings.
  - `poundsToPence` parses from the string, never through a float.
  - `penceToPounds`, the field names and the form state.
- **`features/admin/referral-offer.ts`:** `saveReferralOffer`, ADMIN only, async exports only.
- **`components/staff/ReferralOfferForm.tsx`:** a separate form on `/staff/loyalty`, under
  `LoyaltyConfigForm`, reached from `app/(admin)/staff/loyalty/page.tsx`.
- **Readers:**

| Where | Change |
| --- | --- |
| `referral-codes.ts` | A new code takes the store's offer. |
| `orders.ts` `confirmPayment` | Calls `awardStoreReferralBonus` instead of awarding `REFERRAL_REWARD_POINTS`. |
| `referrals-service.ts` | `getReferralStats` reads the offer in its `Promise.all` and adds `minOrderPence`. |
| `rewards-service.ts` | Signed-in: from the stats. Signed-out with loyalty on: one extra `getReferralOffer`. Loyalty off: the defaults, which nothing shows. |
| `RewardsData` | Gains `minOrderPence`. |
| `ReferralCard`, `WaysToEarnAccordion` | `discountOffPence`, `minOrderPence` and `rewardPoints` are now **required** props; at 0 points the bonus sentence is left out. |
| `RewardsPanel`, `/account/loyalty` | Pass all three. |

- **Docs:**
  - `docs/store-admin-guide/admin-tabs-guide.md` 2.33.0: a Referral offer paragraph in the Loyalty
    section.
  - `docs/client-help-centre/features-settings-reference.md` 1.1.0.
  - The shopper guide is unchanged: it already named no fixed amount (R10 satisfied as is).
- **Tests:**
  - **New:**
    - `tests/referral-offer.test.ts`: parse limits, action, query shapes, bonus;
    - `tests/referral-offer-copy.test.tsx`: card, accordion and share messages;
    - `tests/referral-offer.integration.test.ts`: a real database on `PrismaNeon`, skipped unless
      `REFERRAL_OFFER_TEST_DATABASE_URL` and the two vendor slugs are set. It **passed against dev
      on 22 Dec** and restored every value.
  - **Updated, fixtures and mocks only, no assertion changed:**
    - `tests/referral-codes.test.ts` (a `vendorConfig.findUnique` stub returning null);
    - `tests/referrals-service.test.ts` and `tests/rewards-service.test.ts` (offer and tenant
      mocks);
    - `tests/referrals.test.ts` (4th `buildShareLinks` argument);
    - `tests/rewards-components.test.tsx` (the new required props).

## Decisions taken during the build

- **Required props, not defaults.** `ReferralCard` and `WaysToEarnAccordion` take the offer as
  required props, so a caller that forgets one fails the typecheck instead of quietly showing £5,
  £20 and 100. This surfaced and fixed two pre-existing bugs:
  - `RewardsPanel` and `/account/loyalty` never passed `discountOffPence` to `WaysToEarnAccordion`,
    so "Ways to earn" always said £5;
  - `buildShareLinks` always said a £20 minimum.
- **The bonus is one repository function** (`awardStoreReferralBonus`), unit-tested with a stub, so
  `confirmPayment`'s large harness in `tests/orders.test.ts` didn't need a referral case.
  `awardReferralBonusPoints` already returned 0 for 0 points; the new function skips even the
  account read.
- **`ReferralOffer` and `DEFAULT_REFERRAL_OFFER` live in `lib/referrals.ts`**, not the repository,
  so client components (`RewardsPanel`) can use the defaults without importing the repository
  layer.
- **Field name constant `REFERRAL_BONUS_POINTS_FIELD`**, not `…REWARD_POINTS_FIELD`, so validation's
  `grep REFERRAL_REWARD_POINTS components app` check means what it says.
- **Controlled inputs** in `ReferralOfferForm`: React 19 resets an uncontrolled form once its action
  completes, which would wipe the typed values on a refusal (R5).
- **Accepted input:** amounts may be typed as `5`, `5.5`, `5.00` or `£5.00`. Up to 6 whole-pound
  digits parse, and then the range checks refuse anything too big.
- **The success message** is `role="status"`; the error is `role="alert"`.

## Deviations from the spec

- **Minimum of £0:** R3 lists a minimum range of £0.00-£100.00. Because the discount must be at least
  £1 and may not exceed the minimum, a minimum below £1 is always refused, with the
  discount-above-minimum message, not the minimum-range one. `plan.md` already says so. The test
  `["1", "0", "100"]` pins it.
- **R9's "real database" test is skipped in CI.** It needs `REFERRAL_OFFER_TEST_DATABASE_URL`, like
  `tests/auth-reservations.integration.test.ts`. The stub test in `tests/referral-offer.test.ts`
  covers the same where-clauses in CI. The real run passed against dev at build time; validation
  should run it again:

  ```
  REFERRAL_OFFER_TEST_DATABASE_URL=<.env DATABASE_URL>
  REFERRAL_OFFER_TEST_VENDOR_SLUG=aheed-food-centre
  REFERRAL_OFFER_OTHER_VENDOR_SLUG=srimart
  ```
- **The shopper guide is unchanged** (R10 says its referral wording names no fixed amount; it
  already didn't).

## Known-shaky areas

- **Not seen in a browser:** the `/staff/loyalty` form, the Rewards panel figures after a change,
  and a checkout using a changed referral code (validation R4, R5 and R8 on `npm run preview`).
- **Checkout with a changed code** has no automated end-to-end test. It relies on `placeOrder`
  re-reading the code row, which is pre-existing behaviour.
- **Extra read for signed-out visitors:** on a loyalty-on store, `rewards-service.ts` now makes one
  `vendorConfig` read per call (`getCurrentVendorId().then(getReferralOffer)`) for signed-out
  visitors. It runs on storefront renders and `/api/rewards`. It is cheap (unique index), but it is
  a new query on a hot path.
- **Full suite and build not run yet:** the full `vitest` suite (`--maxWorkers=4`), `npm run build`
  with the iOS 15.4 postbuild, and the `kms/site-internal` build have **not** run on this branch.
  Only the related files (29 files, 471 tests) ran.
- **Other cells' databases:** production and the AFC cell get the columns from the deploy's
  `migrate deploy`. Staging AFC (`ep-shiny-thunder`) gets them from `deploy-staging`. Each store
  keeps £5 / £20 / 100 until an admin saves.
