# Ending Soon (requirements)

Issue: `#1896`. This amends `specs/2026-12-19-promotions-corner-widget/`, which is on staging and not
yet in production. Where the two disagree, this spec wins.

## Terms

- **Day:** 24 hours (86,400,000 ms).
- **Days left:** `daysLeft(endsAt, now) = Math.ceil((endsAt − now) / Day)` for a deal whose end is
  after `now`.
- **Qualifying deal:** a promotion with a discount code, a start date and an end date, whose code
  starts no later and ends no later than the deal. These are `#1872` R1's four rules without the
  72-hour length rule.

## Placement and badge (`lib/promotion-placement.ts`)

R1. `flashDealIssue` becomes `endingSoonIssue`.

- It returns, in this order, the first of `"no-code"`, `"no-dates"`, `"code-outlives-deal"` and
  `"code-starts-late"` that applies, or `null`. The tests are exactly the existing ones.
- The `"too-long"` value, its reason and `endingSoonFrom`'s 72-hour meaning are removed.
- `FlashDealIssue` becomes `EndingSoonIssue`.

R2. `ENDING_SOON_DAYS = 14` is exported. `FLASH_DEAL_MAX_HOURS = 72` stays, and is used only by R3's
"Flash Deal!" rule.

R3. `urgencyTier(p, now)` returns
`"last-chance" | "flash" | "hurry" | "within-week" | "dont-miss" | null`.

It returns `null` when any of these holds:
- `endingSoonIssue(p)` is not null;
- `endsAt <= now`;
- `daysLeft > 14`.

Otherwise it picks by days left:

| Days left | Tier |
| --- | --- |
| 1 | `last-chance` |
| 2–3, and `endsAt − startsAt` ≤ 72 hours | `flash` |
| 2–3, otherwise | `hurry` |
| 4–7 | `within-week` |
| 8–14 | `dont-miss` |

A unit test asserts every one of these boundaries:

| Time left | Result |
| --- | --- |
| 1 ms | `last-chance` |
| exactly 24 h | `last-chance` |
| 24 h + 1 ms | 2 days |
| exactly 72 h | 3 days |
| 72 h + 1 ms | 4 days (`within-week`) |
| exactly 7 days | `within-week` |
| 7 days + 1 ms | `dont-miss` |
| exactly 14 days | `dont-miss` |
| 14 days + 1 ms | `null` |

At 2 days left it also asserts both a 72-hour deal (`flash`) and a 73-hour deal (`hurry`).

R4. `URGENCY_BADGES: Record<UrgencyTier, { label; icon }>` holds exactly:

| Tier | Label | Icon |
| --- | --- | --- |
| `last-chance` | "Last Chance!" | `flame` |
| `flash` | "Flash Deal!" | `lightning` |
| `hurry` | "Hurry, Ends Soon!" | `lightning` |
| `within-week` | "Ends Within a Week!" | `clock` |
| `dont-miss` | "Don't Miss Out!" | `timer` |

R5. `promotionPlacement(p, now)` returns `"widget"` exactly when `urgencyTier(p, now) !== null`, and
`"carousel"` otherwise. `dealKind` and `DealKind` are removed. No caller remains.

R6. `placementSummary(p, now)`, the staff placement line, returns:

- in the window: `Ending Soon · <label>`, e.g. "Ending Soon · Last Chance!";
- qualifying, but more than 14 days left: `Carousel · moves to Ending Soon on <ukDateTime(endsAt − 14 days)>`;
- otherwise: `Carousel · <reason>`, using the existing reasons, or `Carousel`.

`FLASH_DEAL_ISSUE_REASONS` becomes `ENDING_SOON_ISSUE_REASONS`, with one entry per R1 value.

## Ranking and payload

R7. `rankWidgetPromotions(rows, status, now, limit)` (in `lib/promotion-eligibility.ts`):

- keeps the rows that are placed `"widget"` and pass `isPromotionEligible(row, status)`;
- sorts them by `endsAt` ascending, then `priority` descending, then `createdAt` descending;
- returns at most `limit` of them.

The `basket` parameter, the audience and basket ordering, and `WIDGET_PROMOTION_LIMIT` are removed.
`listBasketCategoryIds` stays only if another caller uses it.

R7a. `listEndingSoonCandidates(prisma, vendorId, now)` is new in `lib/repositories/promotions.ts`. It
takes its client and vendor id explicitly, per the repository rules. It returns the vendor's
promotions that meet all of these:
- active;
- placement `WEBSITE`;
- live at `now`: `startsAt <= now`, or no `startsAt`;
- `discountCodeId` not null;
- `endsAt` greater than `now`, and at most `now + 14 days`.

They come ordered by `endsAt` ascending, then `priority` descending, then `createdAt` descending,
`take: 200`, with the same `select` as `listLivePromotions`, including the code fields.

`getWidgetPromotionsForVisitor` uses it in place of
`listLivePromotions(…, WIDGET_CANDIDATE_LIMIT, "WEBSITE")`, and `WIDGET_CANDIDATE_LIMIT` is removed.
It passes the store's `endingSoonMaxDeals` (R20) as R7's `limit`. "Live" must match
`listLivePromotions`' own filter exactly: copy its `where`, then add the R7a conditions.

## Store setting: most deals shown

R20. `VendorConfig` gains `endingSoonMaxDeals Int @default(10)`.

- **Migration:** `prisma/migrations/20261221120000_ending_soon_max_deals/migration.sql` is
  hand-authored (CLAUDE.md: `migrate dev` refuses on dev). It contains only
  `ALTER TABLE "VendorConfig" ADD COLUMN "endingSoonMaxDeals" INTEGER NOT NULL DEFAULT 10;`, under
  a `-- AlterTable` marker and a header saying why it was not generated.
- **Timestamp:** before the PR, compare `prisma/migrations/` with `origin/staging`, and rename the
  folder if the timestamp collides.
- **No other DDL.** In particular, no `pg_trgm` index is dropped.

R21. The `VendorConfig` repository type and read include `endingSoonMaxDeals`.

- A pure `clampEndingSoonMaxDeals(n)` maps any value outside 1–20, or a non-integer, to the nearest
  bound, rounding non-integers down.
- The visitor read uses the clamped value.

R22. `/staff/storefront` (ADMIN, like the rest of the page) shows a number field.

- **Label:** "Most Ending Soon deals shown".
- **Bounds:** `min=1`, `max=20`, `step=1`, filled in with the current value.
- **Help text:** "How many deals ending in the next 14 days the Ending Soon panel and the Shop page
  show, soonest first. Deals beyond this wait until earlier ones end."
- **Saving:** through the existing storefront settings action in `features/admin/storefront`, with
  zod `z.coerce.number().int().min(1).max(20)`. A value outside the range is refused with "Enter a
  whole number from 1 to 20." and nothing is saved.
- **The write** is a singular `update` with no nested writes, so it goes through `getPrisma()`.

## More Deals card and the "All deals" section on /categories

R23. The home carousel (`components/layout/PromotionHero.tsx`) ends with one extra slide marked
`data-more-deals` whenever it shows at least one promotion.

- **Content:** the heading "More Deals", the line "See every offer, including deals ending soon",
  and a link to `/categories#all-deals` labelled "See all deals".
- **Navigation:** the dots, arrows and swipe count it as a slide like any other.
- **No promotions:** with no promotions, there is no carousel and no card, as now.
- **Visible text:** it is static and vendor-neutral, with no count. The card's look follows the
  existing panel tones.
- **Count:** `HERO_PROMOTION_LIMIT` stays 12, and the card is not counted in it.

No `/deals` page is added (owner, 21 Dec 2026).

R24. `getAllDealsForVisitor(userId, now?)` is new and request-scoped, in
`lib/promotion-widget-service.ts`. It returns `{ endingSoon, more }`.

**`endingSoon`** is exactly what `getWidgetPromotionsForVisitor` returns, within the store's limit.
Both functions share one implementation, so the panel and the Shop page can't disagree.

**`more`** is the deals this visitor can use that are not in `endingSoon`, in this order:
1. the qualifying Ending Soon deals cut off by the store limit, soonest first, mapped by
   `toWidgetPromotion` so they keep their badge;
2. then `selectCarouselPromotions(listLivePromotions(prisma, vendorId, now, 200, "WEBSITE"), status, now)`,
   in that function's order.

Each item of `more` carries everything an R25 card needs, plus `urgency`/`urgencyLabel` when it is an
Ending Soon deal. Nothing contains a code. No deal appears twice across the two lists.

R25. `app/(storefront)/categories/page.tsx` renders the deals block directly after
`<WhatsappCommunityBanner>` and before `<BundleRow>`, from one `getAllDealsForVisitor` call. This
replaces R14's separate read; R14's card and row rules stay.

1. **`<section data-ending-soon>`**, the R14 "Ending Soon" row. It is left out when `endingSoon` is
   empty.
2. **`<section id="all-deals" data-all-deals>`**:
   - an `<h2>` "All deals", then a grid of cards: one column at 390 px, two from 768 px and three
     from 1024 px;
   - each card has the `UrgencyBadge` (Ending Soon deals only), the image when there is one, the
     staff `badgeText` pill, the headline and subtitle, `endsLabel` (Ending Soon deals only), the
     excludes-offers note when the code skips offers, and a link to `promotionHref(row)` labelled
     `promotionLabel(row)`;
   - it is left out when `more` is empty.
3. **No deals at all:** both sections are left out. There is no empty state, because the rest of
   the Shop page stays.

A failed read is logged and leaves both sections out. The page still renders. The copy is
vendor-neutral. A `/categories#all-deals` link scrolls to the section, which carries
`scroll-mt-24` so the sticky header does not cover its heading.

R26. `isAutoExpandRoute("/categories")` stays `false`, as R13 sets. No new route is added to
`isWidgetRoute`.

R8. `WidgetPromotion` (`lib/promotion-widget.ts`):

- replaces `kind` with `urgency: UrgencyTier` and `urgencyLabel: string`, taken from `URGENCY_BADGES`;
- keeps every other field.

`GET /api/promotions/widget` still drops deals whose code isn't usable (`isDealCodeUsable`), still
answers `no-store`, and its body still contains no `"code"` key.

## Icons, colours, badge

R9. `components/icons/registry.ts` gains `flame` (noto `fire`) and `lightning` (noto `high-voltage`),
both in the `promotional` family. `npm run icons:build` output is committed, and
`tests/icon-registry.test.ts` passes.

R10. `design-system/tokens/tokens.css` gains these tokens, and each is exposed as a Tailwind colour
utility the same way `--color-danger` is:

| Token | Value |
| --- | --- |
| `--color-urgency-red` | `#c62828` |
| `--color-urgency-yellow` | `#ffd54f` |
| `--color-urgency-orange` | `#bf360c` |
| `--color-urgency-purple` | `#6a1b9a` |
| `--color-urgency-ink` | `#3e2723` |

A unit test computes the WCAG contrast ratio of each badge's text and background and asserts ≥ 4.5:

| Background | Text |
| --- | --- |
| red | white |
| yellow | ink |
| orange | white |
| purple | white |

`brandStyle()` does not override these tokens.

R11. `components/promotions/UrgencyBadge.tsx` renders `<span data-urgency={tier}>` holding the
tier's `<Icon>` and label. It is bold, pill-shaped and uses only the R10 utilities, never a hex
value.

| Tier | Background | Text |
| --- | --- | --- |
| `last-chance` | red | white |
| `flash`, `hurry` | yellow | ink |
| `within-week` | orange | white |
| `dont-miss` | purple | white |

## Panel

R12. `components/promotions/PromotionWidget.tsx` changes as follows:

- The tab's vertical text and the panel heading read "Ending Soon".
- The tab's `aria-label` reads `Ending soon deals (N)`, and the close button's reads
  "Close ending soon deals".
- Each deal shows `<UrgencyBadge>` where the "Ending soon" pill was. The staff `badgeText` pill stays
  beside it.
- The panel lists every deal the endpoint returns, in that order.
- `grep -rn "Flash Deal" components app lib` matches only:
  - the `URGENCY_BADGES` "Flash Deal!" label;
  - comments in the generated `app/(admin)/staff/runbook/docs.ts`.

R13. `isAutoExpandRoute` returns `false` for exactly `/categories`. It stays `true` for
`/categories/<slug>`, `/` and `/search`. `isWidgetRoute` is unchanged, so the tab still shows on
`/categories`.

## /categories section

R14. `app/(storefront)/categories/page.tsx` renders `<EndingSoonRow>`
(`components/promotions/EndingSoonRow.tsx`). It sits directly after `<WhatsappCommunityBanner>` and
before `<BundleRow>`.

- **Data:** `getWidgetPromotionsForVisitor`, with the signed-in user's id from
  `getStorefrontSession()`, or `null`. So the deals and their order equal the panel's for the same
  visitor.
- **A failed read:** the error is logged, and the section is left out. The page still renders.
- **No deals:** it renders nothing. There is no heading and no empty state.
- **Layout:** a `<section data-ending-soon>` with an `<h2>` "Ending Soon", then a horizontally
  scrolling row of cards on phones, the same way `ProductRow` scrolls.
- **Each card** carries:
  - `<UrgencyBadge>`;
  - the image, when there is one;
  - the headline and subtitle;
  - `endsLabel`;
  - `addMoreLabel`, when set;
  - the excludes-offers note, when `excludesOffers` is true;
  - a link to `href` labelled `ctaLabel`.

R15. The copy is vendor-neutral: no store name and no grocery wording. The section renders on
SriMart as on Aheed.

## Other copy and docs

R16. The privacy page's `store_promo_widget` description says "Ending Soon panel" instead of "Flash
Deals panel". The cookie's name, lifetime and purpose are unchanged.

R17. `docs/staff-playbook/staff-tabs-guide.md` (version bumped):

- The panel section describes the R1–R7 rules and badges.
- The placement table lists the R6 lines.
- "Flash Deals and UK consumer law" becomes "Ending Soon and UK consumer law". It states that:
  - every badge is a claim the deal ends;
  - "Flash Deal!" appears only on deals of 72 hours or less;
  - a deal must never be extended, re-run or re-dated after it has shown a badge.
- The `#1872` sanity-check steps use the new names.
- The Storefront settings section documents R22.
- A **"How many deals show, and where"** subsection in the promotions section states:
  - **Carousel:** at most 12 promotions at a time.
    - Those 12 are the store's 12 highest-priority live website promotions.
    - Any of them in Ending Soon, or not for that customer, is left out, so a customer may see fewer
      than 12.
    - The More Deals card comes after them and isn't counted.
  - **More Deals:** the card shows whenever the carousel shows at least one promotion. It takes the
    customer to the Shop page (`/categories`), straight to its **All deals** section. That section
    sits after the WhatsApp banner and the Ending Soon row. It lists every other live deal the
    customer can use, with no store limit: first the Ending Soon deals beyond the limit, with their
    badges, then all the rest.
  - **Ending Soon (panel and Shop page row):** up to the store's "Most Ending Soon deals shown",
    default 10, range 1–20, soonest first.
    - "Flash Deal!" deals are not counted separately. They are Ending Soon deals with that badge,
      within the same limit.
    - A deal beyond the limit, or beyond the carousel's 12, still appears in All deals.

`docs/shopper-help/shopping-guide.md` and `specs/design-system.md` describe the panel, the section,
the badges and the R10 tokens. `kms:validate` exits 0, and the `kms/site-internal` build passes.

R18. `CHANGELOG.md` has an `[Unreleased]` entry naming `#1896`.

R19. These all pass:
- `lint`, `typecheck` and `format:check`;
- `npx vitest run --maxWorkers=4`, with the existing `#1872` tests updated to the new rule;
- `npm run build`, with the iOS 15.4 postbuild;
- `kms:check-generated`.

The only `prisma/` changes are R20's column in `schema.prisma` and its migration folder. There is no
`wrangler` change. `npm run db:generate` runs after the schema edit, in the worktree's own
`node_modules` (not through a junction to the main checkout).
