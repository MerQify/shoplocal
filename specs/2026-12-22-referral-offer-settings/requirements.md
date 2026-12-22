# Referral offer editable by store admins (requirements)

Issue `#1902`.

## Data

R1. `VendorConfig` gains three columns:
- `referralDiscountPence Int @default(500)`;
- `referralMinOrderPence Int @default(2000)`;
- `referralRewardPoints Int @default(100)`.

The migration `prisma/migrations/<timestamp>_referral_offer_settings/migration.sql` is
hand-authored. It contains only `ALTER TABLE "VendorConfig" ADD COLUMN` statements with those
defaults, and a header saying why it was not generated (#895). Its timestamp is later than every
migration on `origin/staging`.

R2. `lib/repositories/referral-offer.ts` exports:
- `getReferralOffer(db, vendorId)`, returning `{ discountPence, minOrderPence, rewardPoints }`. The
  values are the store's own, or the `lib/referrals.ts` constants when the store has no
  `VendorConfig` row.
- `setReferralOffer(prismaWs, vendorId, offer)`. In one `$transaction` it:
  - updates the three `VendorConfig` columns for `vendorId`;
  - sets `value = discountPence` and `minSubtotalPence = minOrderPence` on every `DiscountCode` with
    that `vendorId` and a non-null `referrerUserId`, active or not.

  It returns `{ ok: true, codesUpdated: n }`. When the store has no `VendorConfig` row it returns
  `{ ok: false, reason: "NO_CONFIG" }` and changes nothing. No other store's rows and no
  non-referral code change.

Both take the client and `vendorId` as parameters (repository purity tests).

## Validation

R3. `lib/referral-offer-settings.ts` (a plain module, not `"use server"`) exports
`parseReferralOffer(form)`. It reads three fields:

| Field | Format | Range |
| --- | --- | --- |
| `referralDiscount` | pounds, up to 2 decimals | £1.00-£20.00 |
| `referralMinOrder` | pounds, up to 2 decimals | £0.00-£100.00 |
| `referralRewardPoints` | whole number | 0-1,000 |

It returns `{ ok: true, offer }` in pence and points, or `{ ok: false, error }` with exactly one of
these messages:

| Condition | Message |
| --- | --- |
| Discount not a valid amount, or out of range | `Enter a discount from £1.00 to £20.00.` |
| Minimum not a valid amount, or out of range | `Enter a minimum order from £0.00 to £100.00.` |
| Points not a whole number, or out of range | `Enter bonus points from 0 to 1,000.` |
| Discount bigger than the minimum | `The discount can't be more than the minimum order.` |

A discount **equal to** the minimum is allowed.

## Saving

R4. `features/admin/referral-offer.ts` (`"use server"`, async exports only) exports
`saveReferralOffer(prev, form)`. It:
1. calls `requireVendorRole("ADMIN")` and refuses anyone else, with
   `You don't have permission to change this store's referral offer.`;
2. on a validation error, returns the R3 message and writes nothing;
3. otherwise calls `setReferralOffer` for the admin's own vendor, through a service facade using
   `getPrismaWs()`, and revalidates `/staff/loyalty`.

It returns:
- `{ error: null, saved: true, codesUpdated: n }` on success;
- `This store has no settings record yet.` for `NO_CONFIG`.

## Staff panel

R5. `/staff/loyalty` renders a **Referral offer** section, as a separate form posting to
`saveReferralOffer`. It has three labelled inputs, pre-filled with the store's current values in
pounds and points, and a Save button. Each input's help text says:

| Input | Help text |
| --- | --- |
| Discount | £1-£20 |
| Minimum order | up to £100, and not lower than the discount |
| Bonus | 0 means no bonus |

After a save the section shows `Saved. N referral code(s) updated.` An error shows the R4 message
and keeps the typed values.

## Readers

R6. A new referral code (`getOrCreateReferralCode`) is created with the store's `discountPence` and
`minOrderPence`.

R7. The referrer's bonus in `lib/repositories/orders.ts` is the store's `rewardPoints`, read with
the transaction client. When it is 0, `awardReferralBonusPoints` is not called. The loyalty-off
gate and the self-referral rule are unchanged.

R8. The store's values reach every shopper-facing referral text:
- `getReferralStats` and the Rewards data (`lib/rewards-service.ts`, signed-in and signed-out
  branches) return the store's `discountOffPence`, `rewardPoints` and a new `minOrderPence`;
- `ReferralCard` and `WaysToEarnAccordion` take `minOrderPence` as a prop, used in the copy, the
  share message and `referralTerms(minOrderPence)`;
- both callers of `ReferralCard` (`RewardsPanel`, `/account/loyalty`) pass it;
- no component imports `MIN_REFERRAL_ORDER_PENCE` or `REFERRAL_REWARD_POINTS`;
- when `rewardPoints` is 0, the card and the accordion leave out the "you earn N points" sentence.

## Tests, docs, gates

R9. New tests:
- `parseReferralOffer`: each limit's edges (in and out), a discount equal to the minimum
  (accepted), a discount above it (refused), non-numbers.
- `saveReferralOffer`: refuses a non-ADMIN and writes nothing; saves for the admin's own vendor.
- `setReferralOffer` against a real database on `getPrismaWs()`:
  - it updates the store's referral codes and not a non-referral code or another store's code;
  - it returns `codesUpdated`;
  - `NO_CONFIG` for an unknown vendor.

  The test cleans up its rows.
- Referral bonus: 0 points means no award; a store value of 250 awards 250.
- `ReferralCard`: the minimum, the discount and the points shown come from props, and the points
  sentence is absent at 0.

R10. Docs:
- `docs/store-admin-guide/admin-tabs-guide.md` Loyalty section describes the Referral offer
  fields, their limits, the discount-not-above-minimum rule, and that saving updates codes
  customers already hold. Version bumped.
- `docs/shopper-help/shopping-guide.md` referral wording names no fixed amount.
- `docs/client-help-centre/features-settings-reference.md`'s "Friend Referral Codes" bullet says
  the offer is set under **Loyalty → Referral offer**. Version bumped.
- `kms:validate` exits 0 and the `kms/site-internal` build passes.

R11. `CHANGELOG.md` has an `[Unreleased]` entry naming `#1902` and the migration.

R12. `lint`, `typecheck`, `format:check`, `npx vitest run --maxWorkers=4` and `npm run build`
(with the iOS 15.4 postbuild) pass. `prisma/schema.prisma` changes only by the three columns.
