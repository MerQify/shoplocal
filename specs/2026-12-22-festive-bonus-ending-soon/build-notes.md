# Festive bonus in Ending Soon, and tier rates shown only while a bonus runs (build notes)

Issue `#1910`. Worktree `E:\GitRepositories\shoplocal-wt-1889`, branch
`feature/1910-festive-bonus-ending-soon`, off `docs/1908-post-ship` (`7172a5e0` = `origin/staging`
`3c1c5eb9` + the `#1908` post-ship docs commit, carried forward like `#1908` carried `#1906`'s).
Spec `508c9cd6`, build `a59931c3`. **No migration.** Owner decision: joins the current staging →
production promotion so it is live for Christmas.

## What changed and why

- **`lib/festive-bonus.ts` (new, pure, client-safe):** `festiveBonusCard` (R1), `bonusUrgencyTier`
  and `bonusEndsAt` (R2). The end instant is the UK midnight after `endDay`, built with
  `parseLocalInput(addCalendarDays(endDay, 1) + "T00:00")`, so BST is handled by the same helper deals
  use. Days left come from `daysLeft` (rounds **up**, exactly as deals do).
- **`lib/promotion-fingerprint.ts`:** the FNV-1a loop is extracted as exported `fnv1aHex` (R3);
  `promotionFingerprint` now calls it, and its output is unchanged.
- **`lib/promotion-widget-service.ts`:** `VisitorDeals.bonus`; a private `readBonus` runs in the same
  `Promise.all` as the deal reads, with its own try/catch (R4). `getWidgetPromotionsForVisitor` now
  returns `{ promotions, bonus }` (its only caller is the route).
- **`app/api/promotions/widget/route.ts`:** answers `{ promotions, bonus }` (R5).
- **`components/promotions/PromotionWidget.tsx`:** entries are a tagged union `PanelEntry`
  (`bonus` | `deal`); the old `shown.*` deal rendering moved unchanged under `deal &&`. The bonus
  branch renders the medallion, badge, plain `h2` heading (same `id`/`ref`/`tabIndex`), tier lines,
  ends label, See rewards and **Hide this bonus** (R6, R7). `seeRewards` closes the panel and
  dispatches the event (R8).
- **`lib/rewards-events.ts` (new plain module):** `OPEN_REWARDS_EVENT = "store:open-rewards"`,
  `openRewardsPanel()`. **`RewardsLauncher`** listens while mounted and calls `setOpen(true)`; the
  existing fetch-on-open effect then loads data as on a click (R8).
- **`components/promotions/FestiveBonusDealCard.tsx` (new)** and **`EndingSoonRow`** (`bonus` prop,
  card first); the Shop page passes `deals.bonus` and its error fallback now includes `bonus: null`
  (R9).
- **`components/rewards/LoyaltyRatesCard.tsx`:** `offSeason = tiers.length > 0 && !active` hides the
  tier rows and the examples table; status line text is now `<tierList> bonus rates return during
  festive periods.` (R10). The old "(during a festive bonus period)" caption suffix is gone, since the
  table is no longer shown off-season.
- **Docs (R12):** store-admin guide 2.35.0 (Loyalty: off-season card + pointer to Ending Soon;
  `#1908` post-ship step 5 rewritten for the new wording, new step 6 for the card; Ending Soon section:
  the bonus card, extra to the limit, hideable, removing the period stops it). Shopper guide 1.22.0
  (Festive bonus bullet in Ending Soon; Shop row mention; Reward points: "shows only that rate").
  `ARTIFACT_INDEX.md` and `app/(admin)/staff/runbook/docs.ts` regenerated.
- **Tests:** new `tests/festive-bonus-ending-soon.test.tsx` (35 tests, R1-R10). Existing tests
  changed only where R13 allows:
  - `tests/ending-soon-ui.test.tsx`: two renders pass `bonus={null}` (new required prop, R9);
  - `tests/festive-rewards.test.tsx`: one off-season status string → the R10 wording;
  - `tests/promotion-widget-route.test.ts`: three expectations gain `bonus: null` (R4/R5 shape).

## Decisions taken during the build

- **Loyalty-off short-circuit:** `readBonus` reads the loyalty config first and reads tiers and
  periods only when loyalty is on (one sequential round trip inside an already-parallel branch).
  Rejected: reading all three in parallel always, which costs two pointless queries on every
  loyalty-off store's home page.
- **`activeBonusPeriod` result is cast to `StoredBonusPeriod`**: it returns one of its inputs, so the
  stored `id` is present. Rejected widening `activeBonusPeriod`'s generic signature in `lib/loyalty.ts`
  (shipped in `#1908`; not this slice's scope).
- **See rewards does not return focus to the Ending Soon tab** (a normal close does): the Rewards
  panel takes focus over, and moving focus to the tab first would fight it.
- **The bonus card's heading is plain text**, not a Quick View button, and has no eye button (R7
  says so; Quick View is excluded in the plan).
- **Panel medallion 72 px, Shop-row card medallion 64 px:** sized to their picture boxes.
- **Test expectations corrected during the build:** the first test draft expected a badge on
  22 Dec and wrong boundary tiers; the code follows R2 (`daysLeft` rounds up), so the tests were
  fixed, not the code. In particular, at 22 Dec 12:00 a period ending 6 Jan has 15.5 → 16 days left,
  so **no badge**.

## Deviations from the spec

None.

## Known-shaky areas

- **No badge until 24 Dec for a Christmas period ending 6 Jan.** Correct per R2 (more than 14 days
  → no badge), but the owner may expect a countdown on the card as soon as it ships. Worth confirming
  against the period actually set on staging/production.
- **No bonus period is set on any database yet** (handoff, `#1908`). Until an admin adds one, the
  card never renders, and the off-season rewards card shows on every store with tiers. Validation on
  preview/staging needs a period added (store admin, `/staff/loyalty`).
- **Hide-cookie id with a real uuid:** tests use period id `p1`. A real id gives `bonus-<uuid>`
  (42 characters), which fits the cookie's `PAIR` pattern `[A-Za-z0-9-]{1,64}`; checked by reading
  `lib/promotion-widget-session.ts`, not by a test with a uuid.
- **See rewards on a store where `RewardsLauncher` is not mounted:** the event goes nowhere. The
  launcher is mounted only when loyalty is on, which is also the only case where a card exists, but
  that coupling is not tested end to end.
- **Auto-expand with a bonus alone:** R6 says it works unchanged with the card as an entry; the unit
  tests cover the count and rendering, not the once-per-session auto-expand with zero deals.
- **Not run in the Build:** `npm run build` (with the iOS 15.4 postbuild check) and the
  `kms/site-internal` build (R15). Run in Validate. Run here: lint, typecheck, format:check, full
  vitest (`--maxWorkers=4`: 571 files / 8115 tests green), `kms:validate`, `kms:check-generated`.
