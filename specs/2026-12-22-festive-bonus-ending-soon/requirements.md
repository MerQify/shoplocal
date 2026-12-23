# Festive bonus in Ending Soon, and tier rates shown only while a bonus runs (requirements)

Issue `#1910`. Builds on `#1908` (bonus periods: `lib/loyalty.ts`, `lib/repositories/loyalty-bonus.ts`)
and `#1896`/`#1906` (Ending Soon: `lib/promotion-widget-service.ts`, `components/promotions/`). While
a store's festive bonus period runs, a bonus card leads the home page's Ending Soon panel and the
Shop page's Ending Soon row, on top of the deal limit. Outside a bonus period, the rewards card shows
the Standard rate only. No migration.

## Pure rules (`lib/festive-bonus.ts`, new; client-safe, no request context)

R1. `festiveBonusCard(input)` takes:
- `loyaltyEnabled`;
- `pointsPerPoundEarned`;
- `tiers: LoyaltyTier[]`;
- `periods: StoredBonusPeriod[]` (with `id`);
- `now: Date`.

It returns `null` unless all of these hold:
- loyalty is enabled;
- at least one tier has `multiplierBps > DEFAULT_MULTIPLIER_BPS`;
- `activeBonusPeriod(periods, calendarDayInZone(now))` is not null.

Otherwise it returns a `FestiveBonusCard`:

| Field | Value |
| --- | --- |
| `id` | `bonus-<period id>` (matches the session cookie's id pattern) |
| `headline` | `<period name> bonus` |
| `tierLines` | one string per tier with `multiplierBps > DEFAULT_MULTIPLIER_BPS`, ascending `thresholdPence`: `<Tier name>: <formatPointsRate(pointsPerPoundEarned, multiplierBps)> points per £1 on orders of <formatPrice(thresholdPence)> or more.` |
| `endsLabel` | `Ends <formatBonusDay(endDay)>` (e.g. "Ends Wed 6 Jan") |
| `urgency` | R2's tier, or `null` |
| `urgencyLabel` | `URGENCY_BADGES[urgency].label`, or `null` |
| `fingerprint` | 8 hex characters (FNV-1a, as `lib/promotion-fingerprint.ts`) over the period id, name, start day, end day, `pointsPerPoundEarned` and each listed tier's key, name, threshold and multiplier |

R2. The bonus's end is the start of the UK calendar day after `endDay`. Let `days = daysLeft(end, now)`
(`lib/promotion-placement.ts`). The badge is:

| Days left | Badge |
| --- | --- |
| more than `ENDING_SOON_DAYS` (14) | `null` |
| ≤ 1 | `"last-chance"` |
| ≤ 3 | `"hurry"` |
| ≤ 7 | `"within-week"` |
| otherwise | `"dont-miss"` |

It is never `"flash"`. The midnight boundary follows UK time, including during BST.

R3. The FNV-1a hashing in `lib/promotion-fingerprint.ts` is shared by both fingerprints, not copied.
`promotionFingerprint`'s output is unchanged for every input, and its existing tests pass unchanged.

## Data (`lib/promotion-widget-service.ts`, `app/api/promotions/widget/route.ts`)

R4. `VisitorDeals` gains `bonus: FestiveBonusCard | null`:
- `getWidgetPromotionsForVisitor` and `getAllDealsForVisitor` both fill it, from the store's loyalty
  config, tiers and bonus periods (repository functions, with the vendor passed in);
- `endingSoon` and `more` are unchanged, with the same length and order for the same inputs, so the
  card never takes a deal slot;
- an error reading the bonus is logged and gives `bonus: null`, with deals unaffected;
- a request with no store gives `bonus: null`.

R5. `GET /api/promotions/widget` answers `{ promotions, bonus }` with `Cache-Control` unchanged. On
any error it answers `{ promotions: [], bonus: null }`.

## Panel (`components/promotions/PromotionWidget.tsx`)

R6. The panel's entries are the bonus card, when present and not hidden for the session, followed
by the visible deals:
- the tab renders when there is at least one entry, so a bonus with no deals renders it;
- its count and `aria-label` count, and "Deal X of N", include the card;
- auto-expand once per session works unchanged, with the card as an entry.

R7. While the card is shown, the panel displays:
- in place of the deal picture, a 3D `rewards-coin` medallion (`IconMedallion`, decorative);
- the `UrgencyBadge` when `urgency` is set;
- `headline` as the panel's heading (`id={headingId}`, focusable, as today; plain text, not a Quick
  View button), and no eye button;
- each of `tierLines`;
- `endsLabel` with the clock icon;
- a **See rewards** button styled with `DEAL_BUTTON_CLASSES`;
- a **Hide this bonus** button, which records `id`/`fingerprint` exactly as a hidden deal.

R8. See rewards closes the Ending Soon panel and dispatches `OPEN_REWARDS_EVENT`. Its name, and an
`openRewardsPanel()` helper that dispatches it, live in a new plain module `lib/rewards-events.ts`.
`RewardsLauncher` listens for it while mounted, opens its panel (loading data as on a click), and
removes the listener on unmount.

## Shop row (`components/promotions/EndingSoonRow.tsx`)

R9. `EndingSoonRow` takes `deals` and `bonus`:
- it renders when either is present;
- a new `FestiveBonusDealCard` comes first, in `Card variant="product"` with the same 4:3 picture
  box as `DealCard`;
- the card holds the medallion, the badge, `headline`, `tierLines`, `endsLabel` and See rewards
  (`openRewardsPanel()`);
- it has no hide button and no Quick View.

The Shop page passes `deals.bonus`.

## Rewards card (`components/rewards/LoyaltyRatesCard.tsx`)

R10. When the store has at least one tier and no bonus period is active today:
- the card shows the header, the Standard row, the point value line, and the status line
  `<tierList> bonus rates return during festive periods.`, followed by ` Next: <name>, <start> – <end>.`
  when `nextBonusPeriod` exists;
- the tier rows and the examples table are not rendered.

During an active period, and for a store with no tiers, the card renders exactly as `#1908` R7.

## Copy and docs

R11. No vendor name, tier name, grocery example or fixed figure is written into a component or a
default parameter; every name and figure comes from the store's data.

R12. Docs, with versions bumped:
- the store-admin guide (Loyalty and Ending Soon sections) says the bonus card appears in Ending
  Soon during a period, is extra to the limit, and that off-season the rewards card shows Standard
  only;
- its `#1908` post-ship check gains a step for the card;
- the shopper guide describes the card.

## Tests and gates

R13. New tests in `tests/festive-bonus-ending-soon.test.tsx` cover R1-R10:
- `festiveBonusCard`'s null cases;
- the exact fields for Silver £50 1.25× / Gold £100 1.5×;
- R2's badge at each day boundary, including the last day and 15 days out;
- the fingerprint changing on a rate edit and not on an unrelated one;
- the service's deal list unchanged with a bonus present, and a bonus read error giving `null`;
- the panel rendering for a bonus alone, its count with deals, hiding it, and See rewards
  dispatching the event and closing the panel;
- `RewardsLauncher` opening on the event;
- the Shop row card;
- the rewards card off-season and during a bonus.

Existing tests change only where their expectations depend on R5's response shape, R6's count or
R10's off-season rendering. Each such change is listed in the build notes.

R14. `CHANGELOG.md` updated (Gate 4).

R15. `lint`, `typecheck`, `test`, `format:check`, `build` (with the iOS 15.4 postbuild check),
`kms:validate`, `kms:check-generated` and the `kms/site-internal` build all exit 0.
