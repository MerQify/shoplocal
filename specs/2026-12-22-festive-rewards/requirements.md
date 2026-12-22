# Rewards: per-order rates during festive bonus periods (requirements)

Issue `#1908`.

## Data

R1. A hand-authored migration (#895) `prisma/migrations/<timestamp>_festive_rewards/` only **adds**
two models. Its timestamp sorts after every migration on `origin/staging`.

| Model | Fields | Constraints |
| --- | --- | --- |
| `LoyaltyBonusPeriod` | `id`, `vendorId` (FK → `Vendor`, cascade), `name` (text), `startDate`, `endDate` (`DateTime`, a UK calendar day stored as UTC midnight per `lib/local-datetime.ts`), `createdAt` | index `(vendorId, startDate)` |
| `LoyaltyExampleAmount` | `id`, `vendorId` (FK, cascade), `amountPence` (`Int`), `sortOrder` (`Int`) | unique `(vendorId, amountPence)` |

Nothing is dropped or altered.

## Pure rules (`lib/loyalty.ts`)

R2. `isBonusDay(periods, day)` is `true` when a UK calendar day falls within any period's
`startDate`..`endDate`, both inclusive.

R3. `orderMultiplierBps(tiers, eligibleSpendPence, bonusDay)`:
- with `bonusDay` true, returns the multiplier of the highest tier whose `thresholdPence` ≤ the
  order's eligible spend (`resolveTier`), or `DEFAULT_MULTIPLIER_BPS` when none qualifies;
- with `bonusDay` false, always returns `DEFAULT_MULTIPLIER_BPS`.

R4. `loyaltyExamples(amountsPence, config, tiers)` returns one row per amount, in ascending order:

| Field | Value |
| --- | --- |
| `amountPence` | the amount |
| `rateName` | the tier name, or "Standard" |
| `multiplierBps` | as R3 with `bonusDay` true |
| `points` | `computePointsEarned(amount, pointsPerPoundEarned, multiplierBps)` |
| `valuePence` | `points × pencePerPointRedeemed` |

`DEFAULT_EXAMPLE_AMOUNTS_PENCE = [2500, 4900, 5000, 7500, 10000, 15000, 20000]` is used when a store
has none.

With Standard 1 point per £1, Silver £50/1.25× and Gold £100/1.5×, and 1 penny per point, the rows
are:

| Order | Rate | Points | Value |
| --- | --- | --- | --- |
| £25 | Standard | 25 | £0.25 |
| £49 | Standard | 49 | £0.49 |
| £50 | Silver | 62 | £0.62 |
| £75 | Silver | 93 | £0.93 |
| £100 | Gold | 150 | £1.50 |
| £150 | Gold | 225 | £2.25 |
| £200 | Gold | 300 | £3.00 |

## Earning

R5. `earnPoints` (`lib/repositories/loyalty.ts`) takes `bonusDay: boolean` instead of
`windowSpendPence`, and uses `orderMultiplierBps(tiers, eligibleSpendPence, bonusDay)`.

`confirmPayment` (`lib/repositories/orders.ts`):
- computes `bonusDay` from the store's bonus periods and the UK calendar day of the order's
  `createdAt`;
- no longer reads `windowSpendPence` for earning.

The ledger entry's existing fields record the multiplier used. The referral bonus, the reversal,
the loyalty-off gate and the rounding are unchanged.

## Staff

R6. In `/staff/loyalty` (ADMIN only, each server action re-checking `requireVendorRole("ADMIN")`):

**(a) Festive bonus periods.** The section lists the store's periods by `startDate`. The add form
has name, first day and last day:

| Check | Message on refusal |
| --- | --- |
| Name 1-60 characters | `Enter a name of up to 60 characters.` |
| Valid dates, first day on or before the last day | `The first day must be on or before the last day.` |

Each period has a **Remove** button. The repository functions take `prisma` and `vendorId`
explicitly, and a remove is scoped to the vendor.

**(b) Example order amounts.** One text field, saved by its own action, takes a comma-separated
list of pounds. Its rules:
- 1-10 values;
- each from £1 to £1,000, with up to 2 decimals;
- duplicates are removed.

Refusal message: `Enter 1 to 10 amounts from £1 to £1,000, separated by commas.` Saving replaces
the store's rows in one transaction (`getPrismaWs()`).

**(c) Tier window.** The **Tier window (days)** field is removed, and `saveLoyaltyConfig` no
longer reads or writes `tierWindowDays`.

## Shoppers

R7. `components/rewards/LoyaltyRatesCard.tsx` renders, from props only:

1. **Header:** "Sign in and earn reward points every time you shop at <storeName>." when signed
   out, or "Earn reward points every time you shop at <storeName>." when signed in.
2. **Rates:**
   - a **Standard** row: "Earn <n> point(s) per £1 spent.";
   - one row per tier, ascending: "Spend <£threshold> or more in a single order and earn <rate>
     points per £1.", where the rate is `pointsPerPoundEarned × multiplier`, to at most 2 decimals.

   Each row has a coloured badge from existing tokens and the registry, with no emoji.
3. **Point value:** "<100> points = <£X> off your next shop!", where £X is
   `100 × pencePerPointRedeemed`.
4. **Bonus status:**
   - while today is a bonus day: "<name> bonus on until <last day, e.g. Wed 6 Jan>.";
   - otherwise: "Silver and Gold rates apply during festive bonus periods.", using the store's tier
     names, followed by "Next: <name>, <first day> – <last day>." when a later period exists.
5. **Worked examples:** a `<table>` with a caption and columns Order value / Reward rate / Points
   earned / Value, with R4's rows.

The store name comes from the store profile, never a literal.

R8. Where it shows:
- `RewardsData` (`lib/rewards-service.ts`, signed-in and signed-out) and `/account/loyalty` supply
  R7's inputs: tiers, rates, point value, periods and example amounts.
- `RewardsPanel` and `/account/loyalty` render `LoyaltyRatesCard`.
- The Rewards panel's "Tier: <name>" line and `/account/loyalty`'s "Current tier", "Tier rate" and
  "Spend £X more in the next N days" blocks are removed.
- `WaysToEarnAccordion`'s tier-boost line reads "Festive bonus: up to <max>× points on bigger
  orders."

## Tests, docs, gates

R9. Tests:
- R2's inclusive edges;
- R3, bonus and non-bonus;
- R4, the exact table above and the default amounts;
- the earn path: a £50 order on a bonus day earns 62 and on another day 50, and a £100 order on a
  bonus day earns 150;
- the staff validation messages, and admin-only refusal for all three actions;
- `LoyaltyRatesCard`'s copy, the active and inactive status, the table, and the store name from
  props.

Existing loyalty tests change only where they assert the rolling-window tier or the removed UI. Each
such change is listed in the build notes.

R10. Docs:
- **Store-admin guide**, Loyalty: bonus periods, example amounts, per-order tiers and the removed
  window. Version bumped.
- **Shopper guide:** how rewards work, with no fixed figures. Version bumped.
- **CHANGELOG** `[Unreleased]` entry naming `#1908` and the migration.

`kms:validate` and the `kms/site-internal` build pass.

R11. These all pass:
- `lint`, `typecheck`, `format:check`;
- `npx vitest run --maxWorkers=4`;
- `npm run build`, with the iOS 15.4 postbuild.
