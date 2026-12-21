# Ending Soon (validation)

This slice amends `#1872`, which is not yet in production. Validate it from a fresh context, on
preview with dev data, at phone, tablet and desktop widths.

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1–R6 | Unit | `tests/promotion-placement.test.ts` asserts every R3 boundary, the 72 h / 73 h pair, `URGENCY_BADGES` exactly, R5, and each R6 line. `grep -rn "dealKind\|too-long\|flashDealIssue" lib components app tests` prints nothing. |
| R7 | Unit | `tests/promotion-eligibility.test.ts` covers four rows: an ineligible audience, and three eligible ending at +5 d, +1 d and +10 d. The result is +1 d, +5 d, +10 d. An equal `endsAt` is ordered by priority. With `limit` 2, only +1 d and +5 d come back. |
| R7a | Unit + read | A repository test asserts the `where` (`discountCodeId` not null, `endsAt` window, live, `WEBSITE`), the `orderBy` and `take: 200`. Diff the `where` against `listLivePromotions`. `grep -n "WIDGET_CANDIDATE_LIMIT" -r lib` prints nothing. |
| R20 | Read + DB | Read the migration SQL: exactly one `ALTER TABLE … ADD COLUMN`. Check the env first (CLAUDE.md): `DIRECT_URL`/`DATABASE_URL` must not be exported, and `.env`/`.dev.vars` must name the dev host. Then `npx prisma migrate deploy` on dev only; the owner may need to run it, as auto mode blocks it. A read-only dev query shows the column, with 10 on every existing row. No staging or production database is touched by hand. |
| R21 | Unit | The clamp tests: 0→1, 21→20, 5.7→5, `NaN`→10 (the default). |
| R22 | Unit + preview | The action test: 0, 21 and "abc" are refused with the R22 text, and 12 is saved. On preview as staff: set 2 → the panel and `/categories` show only the two soonest of the five test deals. Set it back to 10. |
| R8 | Unit + curl | `tests/promotion-widget-route.test.ts` asserts `urgency` and `urgencyLabel`, and no `"code"` key. On preview: `curl -s http://localhost:8787/api/promotions/widget` gives the same shape. |
| R9 | Gates | `npm run icons:build` leaves no diff. `tests/icon-registry.test.ts` passes. |
| R10 | Unit + read | The contrast test passes, each pair ≥ 4.5. `grep -n "urgency" design-system/tokens/tokens.css` lists five tokens. `brandStyle` does not mention them. |
| R11, R12 | Component + browser | The component tests find `[data-urgency]` with each label. On preview, the tab reads "Ending Soon", and each deal shows its badge in the right colour and icon. Screenshot at 390 px, 768 px portrait, 1024 px landscape and 1440 px. Run the R12 grep. |
| R13 | Unit + browser | The `promotion-widget-routes` tests. On preview, in a fresh private window: `/categories` shows the tab, and the panel stays closed; `/` opens it by itself. |
| R14, R15 | Browser + curl | On preview, the `/categories` HTML has `data-ending-soon` after the WhatsApp banner and before "Value Bundles", with the same deals in the same order as the panel. With no qualifying deals, `data-ending-soon` is absent. The phone width scrolls sideways with no page overflow. The SriMart preview host renders the section with no Aheed wording. |
| R23 | Component + browser | The `PromotionHero` test: with 2 promotions there are 3 slides, the last `[data-more-deals]` linking to `/categories#all-deals`. With 0 promotions there is no card. On preview the dots include the card, and arrows and swipe reach it at 390 px and 1440 px. Following the link lands on the "All deals" heading, not hidden under the sticky header. `ls app/(storefront)` has no `deals` folder. |
| R24, R25 | Unit + browser | The service test: with limit 2 and five Ending Soon deals, `endingSoon` holds the 2 soonest; `more` starts with the other 3 (soonest first, with badges), then the carousel deals; no deal appears twice, none is for another audience, and the JSON has no `"code"` key. On preview, set the limit to 2: `/categories` shows, in this order, the WhatsApp banner, the Ending Soon row (2 deals), All deals (3 badged deals, then the rest), then Value Bundles. With every test deal inactive, both sections are absent and the page renders. Check the grid at 390, 768 and 1024 px, and SriMart's wording. |
| R26 | Unit | The `promotion-widget-routes` tests: `/categories` is a widget route but not an auto-expand route, and no `/deals` route exists. |
| R16 | Read | The privacy page text. |
| R17 | Read + build | Guide version bumped, the four consumer-law statements present, the "How many deals show, and where" subsection with every number matching the code (`HERO_PROMOTION_LIMIT`, the R20 default, the R22 range), `kms:validate` 0, `kms/site-internal` build passes. |
| R18 | Read | `git diff origin/staging -- CHANGELOG.md` shows the entry. |
| R19 | Gates | All the commands exit 0. `git diff --name-only origin/staging` has no `wrangler` path, and its only `prisma/` paths are `schema.prisma` and the R20 migration folder. |

**Preview data:** a guarded scratch script makes five store-wide website promotions, each with its own
10% code dated inside it:

| Ends in | Expected |
| --- | --- |
| 20 h | Last Chance! |
| 60 h, a 72 h deal | Flash Deal! |
| 60 h, a 10-day deal | Hurry, Ends Soon! |
| 5 days | Ends Within a Week! |
| 10 days | Don't Miss Out! |

It also makes one ending in 20 days (carousel) and one with no code (carousel). It deletes them all
afterwards. Do not commit the script.

## Staging checks

### SC-1: Ending Soon on staging

- **Covers:** #1896 (and re-runs #1872's panel checks under the new names)
- **Prerequisites:**
  - a staff login on each staging store;
  - test deals like the preview data above, marked `[TEST]`, each made inactive afterwards.
- **Automated tests:** `tests/promotion-placement.test.ts`, `tests/promotion-eligibility.test.ts`.

1. In a new private window, open the home page and answer the cookie banner.
   *Expected:* the Ending Soon panel opens, with the deals soonest first and each badge correct.
2. Open `/categories`.
   *Expected:* the panel stays closed. The Ending Soon section sits after the WhatsApp banner with
   the same deals.
3. Open `/staff/promotions`.
   *Expected:* each test deal's placement line matches R6.
4. Repeat steps 1-2 on SriMart staging and on a phone.
   *Expected:* the same deals, no Aheed wording, and no sideways page scroll.
5. After the deploy, read `/staff/storefront` on each staging store.
   *Expected:* "Most Ending Soon deals shown" reads 10, which shows the migration reached that
   store's database, the AFC cell's included. Set it to 2.
   *Expected:* the panel and the Ending Soon row show only two deals, and All deals lists the rest
   with their badges. Set it back to 10.
6. On the home page, swipe to the end of the carousel.
   *Expected:* a "More Deals" card. Its link opens `/categories` at the "All deals" section, below
   the WhatsApp banner and the Ending Soon row.

## Results

Not yet run.
