# Ending Soon (build notes)

Worktree `E:\GitRepositories\shoplocal-wt-1889` (its folder name is historical). Branch
`feature/1896-ending-soon`, created from `feature/1893-post-ship-docs`, which sits on
`origin/staging` `7e830dbc`. The worktree has its own `npm ci`, so `node_modules` is not a junction.
Its `.env` and `.dev.vars` name the dev database `ep-withered-wildflower`.

**Commits on the branch:**
- three carried-forward post-ship docs commits for `#1893`/`#1891`/`#1894`: `38257f61`,
  `e246d1db` and `13aac553` (the roadmap row, the staff guide sanity check, the CLAUDE.md curl
  trap and the index rebuild);
- `5d2b794e`: the spec;
- `70e53294`: the build;
- these notes.

**The migration on dev.** The owner ran `npx prisma migrate deploy` on 21 Dec 2026, because auto
mode blocks it. It targeted `ep-withered-wildflower` and applied only
`20261221120000_ending_soon_max_deals`. No staging or production database has been touched.

**Release context** (owner, 21 Dec 2026): the next production promotion carries `#1871`, `#1872`
(+`#1876`), `#1889`, `#1893`, `#1891`, `#1894`, this slice (`#1896`) and `#1897`. `#1897` (bundle
Quick View) has an approved spec, `79aab243`, on the local branch
`feature/1897-bundle-quick-view`, which is not built yet. Because this branch carries a migration,
its staging merge is **asked for**, not done automatically.

## What changed and why

- **`lib/promotion-placement.ts`** (R1–R6).
  - `endingSoonIssue` is `#1872`'s four rules without the length rule.
  - `daysLeft` is `ceil(ms / day)`.
  - `urgencyTier` picks the badge. "Flash Deal!" needs `endsAt − startsAt` ≤ 72 h.
  - `URGENCY_BADGES` holds the labels and icons. `promotionPlacement` is "widget" exactly when there
    is a tier.
  - `placementSummary` gives the R6 lines.
  - `endingSoonFrom` now means `endsAt − 14 days`.
  - `dealKind` and `DealKind` are removed.
- **`lib/repositories/promotions.ts`.**
  - `listEndingSoonCandidates` (R7a) copies `listLivePromotions`' `where`, plus
    `channel: "WEBSITE"`, `discountCodeId: { not: null }` and `endsAt` in `(now, now+14d]`. It
    orders by `endsAt` asc, priority desc, createdAt desc, `take: 200`.
  - It imports `ENDING_SOON_DAYS` from the pure placement module. The type import runs the other
    way, so there is no runtime cycle.
  - `listBasketCategoryIds` is deleted: its only caller was the old basket ranking.
- **`lib/promotion-eligibility.ts`.** `rankWidgetPromotions(rows, status, now, limit)` sorts
  soonest end first. The basket and audience ordering, `WidgetBasket` and `WIDGET_PROMOTION_LIMIT`
  are gone.
- **`lib/promotion-widget.ts`.** `WidgetPromotion` swaps `kind` for `urgency` and `urgencyLabel`.
  The new `DealCard` type is a `WidgetPromotion` whose `urgency`/`urgencyLabel` may be null, and
  `toCarouselDealCard` maps a carousel promotion with no badge, end line or "add more".
- **`lib/promotion-widget-service.ts`.**
  - One private `readVisitorDeals(userId, now, withMore)` backs both
    `getWidgetPromotionsForVisitor` (the panel) and `getAllDealsForVisitor` (the Shop page), so they
    can't disagree.
  - It reads the store limit from `getCurrentVendorProfile().endingSoonMaxDeals`, clamped.
  - It ranks every usable candidate, and `shown` is the first `limit` of them.
  - `more` is the deals beyond the limit (mapped with their badge), then
    `selectCarouselPromotions(listLivePromotions(…, 200, "WEBSITE"))`, minus any id already ranked.
  - The panel path skips the live read (`withMore` false), so the endpoint still makes one promotion
    query.
- **Store setting** (R20–R22).
  - `prisma/schema.prisma` gains `VendorConfig.endingSoonMaxDeals Int @default(10)`.
  - The migration SQL is Prisma's own `migrate diff` output against the staging schema, unchanged,
    under a hand-authored header.
  - `lib/ending-soon-settings.ts` (a plain module) holds the field name, bounds, zod schema, error
    text, `clampEndingSoonMaxDeals` and the form state.
  - The repository gains `setVendorEndingSoonMaxDeals`, a singular childless `update` on
    `getPrisma()`.
  - The facade is `lib/vendor-service.ts` `setEndingSoonMaxDeals`.
  - The action is `features/admin/ending-soon.ts`, and the form is
    `components/staff/EndingSoonSettingsForm.tsx`, rendered in `/staff/storefront`'s
    `marketingSlot` after Marketing consent.
  - `fetchVendorProfile` selects the column, so `VendorProfile.endingSoonMaxDeals` is set.
- **Icons and tokens** (R9, R10).
  - The registry gains `flame` (noto `fire`) and `lightning` (noto `high-voltage`) in the
    promotional family, and `npm run icons:build` regenerated the icon data.
  - Five `--color-urgency-*` tokens go in `@theme`, so Tailwind v4 exposes them as
    `bg-urgency-*`/`text-urgency-*`.
  - The four badge pairs are added to `tests/design-tokens-contrast.test.ts` `PAIRS`.
- **UI.**
  - `components/promotions/UrgencyBadge.tsx`.
  - `DealCard.tsx`, shared by the Ending Soon row and All deals.
  - `EndingSoonRow.tsx`, which uses `HorizontalScroller` like `ProductRow`.
  - `AllDealsSection.tsx`: `id="all-deals"`, `scroll-mt-24`, a 1/2/3-column grid.
  - `PromotionWidget.tsx`: the rename, plus `UrgencyBadge` in place of the "Ending soon" pill.
  - `PromotionHero.tsx`: `slides = count + 1`. Rotation, dots and labels count the card, and the
    last slide is `data-more-deals`.
  - `/categories` makes one `getAllDealsForVisitor` call (session through `getStorefrontSession`),
    caught and logged on failure, and renders both sections between `WhatsappCommunityBanner` and
    `BundleRow`.
- **`isAutoExpandRoute`** drops exactly `/categories` (R13).
- **Copy.**
  - The privacy page cookie line, and every "Flash Deals" comment in code.
  - The route's log line is now "Ending Soon deals could not be read".
- **Docs.**
  - Staff guide 2.35.0: the placement section and table, "How many deals show, and where", the
    `#1872`/`#1876`/`#1896` sanity check (steps 1–10), and "Ending Soon and UK consumer law".
  - Store-admin guide 2.32.0: the "Ending Soon deals" settings section.
  - Shopper guide 1.17.0.
  - `specs/design-system.md` 1.30.0: the urgency badge table and the More Deals card.
  - Icon standards 1.3.0: the inventory rows `icon:flame` and `icon:lightning`.
  - The CHANGELOG entry (Gate 4).
- **Tests.**
  - Rewritten: `promotion-placement` (every R3 boundary, and the 72 h / 73 h pair).
  - Updated: `promotion-eligibility` (ranking, the limit, the 14-day carousel window),
    `promotion-widget-route` (shape, the R7a `where`/`orderBy`/`take`, the store limit and clamp,
    soonest first, the badge mapping, and a new `getAllDealsForVisitor` describe), and
    `promotion-widget-routes` (`/categories` is not auto-expand).
  - Updated for the extra slide: `promotion-hero-enlarge` ("of 3") and `perf-and-a11y-landing`
    (the controls come after the More Deals slide).
  - Updated: `privacy-cookies-section`, and `icon-lucide-manifest` (`flame` and `lightning` added to
    the allowed additions).
  - New: `ending-soon-settings` (clamp and action) and `ending-soon-ui` (badge, row, All deals,
    More Deals).

## Decisions taken during the build

- **The badge's colour is decided in the component, not in `URGENCY_BADGES`.**
  `URGENCY_BADGES` is in `lib/` and holds data only, so the label and icon are unit-tested without
  rendering. Tailwind class names live in `UrgencyBadge`, where the scanner sees them.
- **Labels are not uppercased.** The badge shows "Last Chance!" exactly as written, so the label
  in the code equals what the shopper reads.
- **The More Deals slide's icon is `h-6`.** A larger decorative icon outside `components/icons/`
  fails `icon-medallion-coverage` (R16), so the heading icon stays below 32 px.
- **When a carousel has one promotion,** it now rotates between that promotion and the More Deals
  card, and shows dots, because there are two slides. That follows from R23's "counts as a slide
  like any other".
- **`more` de-duplicates by id against everything ranked.** The placement rule already keeps the
  two lists apart, so this is a guard, not a rule.
- **`DealCard` link** uses `promotionHref`/`promotionLabel`, the carousel's own CTA rules, so a
  bundle deal lands on `/bundles/<slug>` as it does from the carousel.
- **The staff guide's 1-day badge row.** The table shows 🔥/⚡/🕒/⏳ glyphs to help staff recognise
  the badges. The storefront itself uses registry icons, never emoji.

## Deviations from the spec

- **R22, the action.** The spec said the field saves "through the existing storefront settings
  action in `features/admin/storefront`". The build adds its own action instead,
  `features/admin/ending-soon.ts` `saveEndingSoonSettings`, with its own form, rendered in the
  same `/staff/storefront` page. This copies the marketing-consent setting exactly (`#1134`:
  `features/admin/marketing-consent.ts` and `MarketingConsentSettingsForm`).
  - **Why:** the main storefront form is a 1,100-line form whose action validates and writes a
    large set of fields together. Threading one more number through it would make a bad value refuse
    the whole save.
  - **What the requirement still gets:** the same zod rule (`z.coerce.number().int().min(1).max(20)`),
    the same error text, and the same ADMIN gate. The validator should judge R22 against that
    behaviour.
- **R12, the remaining "Flash Deal" text.** It matches only `URGENCY_BADGES`' "Flash Deal!" label,
  plus two comments in `lib/promotion-placement.ts` that explain that label (lines 6 and 19). The
  spec allowed only the label and the generated runbook. The two comments document the 72-hour
  rule and are deliberate.

## Known-shaky areas

- **No browser or preview run yet.** Everything visual, and every row marked "browser" in
  `validation.md`, is unverified:
  - badge colours and icons in the real build;
  - the panel at four widths;
  - the More Deals card's look in the hero's two-column layout;
  - the `#all-deals` scroll landing under the sticky header;
  - the row's horizontal scroll at 390 px, and the grid at 768 and 1024 px.

  Validate on `npm run preview` with the scratch data `validation.md` describes.
- **`/categories` render cost.** The page now makes the per-visitor deals read: two promotion
  queries, the customer status, the cart summary, and an eligibility read per coded deal when the
  basket is not empty. It also already reads the cart for the product rows (request-memoised).
  Watch its render time on staging.
- **Cache interplay.** The home carousel still comes from the shared landing cache (`-v2` key; the
  row shape is unchanged, so no bump). Placement is judged at request time, so a deal moves from the
  carousel to Ending Soon at its 14-day mark even from a cached row. `ending-soon` rows are never
  cached per visitor.
- **"All deals" with the same deal in two places.** A store-wide carousel promotion and a coded
  Ending Soon deal for the same product are two promotions, so both show. That is expected, but
  check that it reads sensibly.
- **The migration** is applied on dev only. Staging and the AFC cell get it from the deploy
  workflows' `migrate deploy` after the merge. SC-1 step 6 (`validation.md`) is the check that it
  arrived: the field reads 10 on each staging store.
- **Gates run in the build:**
  - typecheck, lint and `format:check` are clean;
  - the full vitest run (`--maxWorkers=4`) had 7,974 passing and 6 failing before the fixes;
  - three of those were icon tests, fixed in the build commit, and re-run green;
  - the other three were database tests failing only on the missing column, and they passed after
    the dev migration;
  - `npm run build` and the iOS 15.4 check (194 files) pass;
  - `kms:validate`, `kms:coverage` (baseline matches), `kms:check-generated` and the
    `kms/site-internal` build all pass.
