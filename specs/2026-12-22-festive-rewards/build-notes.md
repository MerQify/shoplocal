# Rewards: per-order rates during festive bonus periods (build notes)

Issue `#1908`. Worktree `E:\GitRepositories\shoplocal-wt-1889`, branch `feature/1908-festive-rewards`
(off `docs/1906-post-ship` = `origin/staging` `e23b1104` + the #1906 post-ship docs carried forward).
Spec `9df8c3c9`, build `05987cdd`. Migration `20261222140000_festive_rewards` applied to **dev** by
the owner (22 Dec, `ep-withered-wildflower`, only this migration). Owner decision: ships in **this**
release; the staging merge needs owner approval (migration).

## What changed and why

- **Schema/migration:** `LoyaltyBonusPeriod` and `LoyaltyExampleAmount` (+ `Vendor` back-relations).
  DDL byte-identical to `prisma migrate diff` from the staging schema; additive only.
- **`lib/loyalty.ts`:** `BonusPeriod`, `isBonusDay`, `activeBonusPeriod`, `nextBonusPeriod`,
  `orderMultiplierBps` (bonus day → the ORDER's tier via `resolveTier`; otherwise 1×),
  `DEFAULT_EXAMPLE_AMOUNTS_PENCE`, `loyaltyExamples`, `LoyaltyRatesData`, `formatBonusDay`,
  `formatPointsRate`.
- **Earning:** `earnPoints` takes `bonusDay` (not `windowSpendPence`); the ledger's `tierKey` is the
  tier that actually applied (null off-season). `confirmPayment` reads the store's periods and uses
  `calendarDayInZone(order.createdAt)`; `findOrderForWebhook`/`WebhookOrder` gain `createdAt`.
  `windowSpendPence` is no longer called for earning (still exported; `loyalty-service.windowSpend`
  is now unused by these pages).
- **Repository/service:** `lib/repositories/loyalty-bonus.ts` (list/add/remove periods, list/replace
  amounts; every query carries `vendorId`; replace is a WS transaction), `lib/loyalty-bonus-service.ts`.
- **Staff:** `lib/loyalty-bonus-settings.ts` (parse + exact messages), `features/admin/loyalty-bonus.ts`
  (three ADMIN-only actions), `components/staff/LoyaltyBonusForm.tsx` on `/staff/loyalty`.
  `LoyaltyConfigForm` loses the "Tier qualifying window (days)" field (replaced by a one-line
  explanation); `saveLoyaltyConfig`/`LoyaltySettingsInput` no longer carry `tierWindowDays` (the
  column stays, untouched).
- **Shoppers:** `components/rewards/LoyaltyRatesCard.tsx`; `getLoyaltyRates` in
  `lib/rewards-service.ts`; `RewardsData.tier` → `RewardsData.rates`; `RewardsPanel` and
  `/account/loyalty` render the card and drop the personal tier / "Current tier" / "Tier rate" /
  "Spend £X more in the next N days" blocks; `WaysToEarnAccordion`'s line → "Festive bonus: up to
  N× points on bigger orders."
- **`scripts/lib/neon-migration-plan.ts`:** both new models classified `copy` ("store settings"),
  like `VendorLoyaltyTier` — `tests/neon-migration-plan.test.ts` requires every model listed.
- **Docs:** store-admin guide 2.34.0 (Loyalty: per-order tiers, bonus periods, example amounts,
  removed window, update a "Rewards" promotion text); shopper guide 1.21.0 (new **Reward points**
  bullet, no fixed figures).
- **Tests:** new `tests/festive-rewards.test.tsx` (30: R2-R7), `tests/festive-rewards.integration.test.ts`
  (real DB, skipped unless `FESTIVE_REWARDS_TEST_DATABASE_URL` + two vendor slugs; **passed against
  dev** at build time).
  **Existing tests changed (R9's list):**
  - `tests/fixtures/webhook-order.ts` — adds `createdAt` (new required `WebhookOrder` field).
  - `tests/referrals-service.test.ts`, `tests/rewards-service.test.ts` — mock
    `@/lib/loyalty-bonus-service` (the new reads; without it one test reached a real database).
  - `tests/rewards-service.test.ts` — the loyalty-off shape asserts `rates: null` instead of
    `tier: null` (the field changed per R8).
  - `tests/rewards-components.test.tsx` — `"Loyalty tier boosts"` → `"Festive bonus"` (R8 copy); the
    two `RewardsData` fixtures `tier: null` → `rates: null`.

## Decisions taken during the build

- **"Values should be configurable"** (owner, at approval) read as: every figure shoppers see comes
  from settings — including the example amounts, made editable. Recorded in the spec.
- **Signed-out visitors on a loyalty store now get rates** (the card's "Sign in and earn…" header is
  for them), so `getRewardsDataForUser`'s signed-out branch reads tiers, periods, amounts and the
  referral offer. The loyalty-off branch reads nothing extra.
- **Badge colours by position** (first tier = silver-ish surface, second = the yellow urgency token,
  the rest = action), no emoji, no new tokens.
- **Off-season table caption** adds "(during a festive bonus period)" so the examples never read as
  today's rate when no period runs. Not in R7's text; it only clarifies.
- **The status names the store's own tiers** ("Silver and Gold rates apply…"), joined with "and".
- **Weekday in the spec corrected:** 6 Jan 2027 is a Wednesday; the spec said "Tue" (caught by the
  card test). `plan.md`'s bare `<placeholders>` wrapped in code (the MDX docs build failed on them).

## Deviations from the spec

- None beyond the clarifying caption above.

## Known-shaky areas

- **Hot path:** every storefront render for a signed-out visitor on a loyalty store now makes ~4 small
  extra reads (tiers, periods, amounts, referral offer). Indexed and parallel, but new load.
- **Points at payment, not at placing:** the bonus day is the order's `createdAt` UK day, so an order
  placed on the last bonus day and paid after midnight still gets the bonus (intended), and one
  placed the day before a period starts does not.
- **No real browser yet:** the staff form, the card in the panel and on `/account/loyalty`, mobile
  widths. Validation must check on preview.
- **A real paid order earning the bonus** is unit-tested only (`earnPoints`); `confirmPayment` needs a
  Stripe webhook, which preview cannot receive. Staging SC-1 step 3 covers it with a test card.
- **Existing tier data:** stores keep their `VendorLoyaltyTier` rows; with **no bonus period** set,
  every order now earns 1× — a real drop for any store that relied on tiers all year. Production has
  no tier promises outside the store's own "Rewards" promotion text, which staff must update.
