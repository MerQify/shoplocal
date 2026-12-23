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

### Run 1: 21 Dec 2026, build `70e53294` (notes `af9a444d`) on spec `5d2b794e`: PASS locally after one comment fix; SC-1 pending

**Not independent:** the same session that wrote the spec and the build, on Opus 5.5. The owner
invoked `/validate` without a Clear. A fresh-session re-check before production is recommended.

**Preview data.** A guarded scratch script (refusing any host but `ep-withered-wildflower`) made
seven `[TEST]` website promotions on both Aheed (the preview default) and SriMart, with codes
`VAL1896A`–`F` dated inside their deals:

| Deal | Ends in |
| --- | --- |
| A | 20 h, a 68 h deal |
| B | 60 h, a 72 h deal |
| C | 60 h, an 8.5-day deal |
| D | 5 d |
| E | 10 d |
| F | 20 d |
| G | 5 d, with no code |

Teardown output: "deleted promos 14 codes 12; limits reset to 10". All 90 config rows read 10
afterwards. The script was deleted; nothing was committed.

| Req | Result | Evidence |
| --- | --- | --- |
| Pre-flight | Pass | Full `npx vitest run --maxWorkers=4`: 565 files, 7,980 tests, 1 skipped. Lint, typecheck and `format:check` are clean. `npm run build` (inside `npm run preview`) and the iOS 15.4 check pass. |
| R1–R6 | Pass | `tests/promotion-placement.test.ts` (23) covers every R3 boundary, the 72 h / 73 h pair, `URGENCY_BADGES`, R5 and the R6 lines. The `dealKind\|too-long\|flashDealIssue` grep prints nothing. **On preview `/staff/promotions`** (signed in as the seeded demo admin on localhost), the placement lines read: A "Ending Soon · Last Chance!", B "· Flash Deal!", C "· Hurry, Ends Soon!", D "· Ends Within a Week!", E "· Don't Miss Out!", F "Carousel · moves to Ending Soon on Sun 27 Dec, 7:30 pm", G "Carousel · no discount code". |
| R7 | Pass | Unit (soonest first, the equal-end tie-break, the limit). On preview the endpoint order was A, C, B, D, E. B and C end at the same instant with equal priority, so the newer C comes first, as R7 says. |
| R7a | Pass | The route test asserts the exact `where`, `orderBy` and `take: 200`. The `WIDGET_CANDIDATE_LIMIT` grep prints nothing. |
| R8 | Pass | `curl -i /api/promotions/widget` on preview returned `200` with `Cache-Control: private, no-cache, no-store, must-revalidate`. It returned five deals with `urgency`/`urgencyLabel` and no `"code"` key; F and G were absent. |
| R9 | Pass | `npm run icons:build` leaves no diff. `icon-registry`, `icon-lucide-manifest` and `icon-slots` pass. |
| R10 | Pass | The contrast test passes. The tokens file has five `urgency` tokens, and `lib/vendor-theme.ts` does not mention them. The compiled CSS (`.open-next/…/0ba59663388d16f5.css`) has `.bg-urgency-red/yellow/orange/purple` and `.text-urgency-ink` with the five hex values. |
| R11, R12 | Pass (after fix) | Component tests find `[data-urgency]` with each label. **In the browser at 1280 px:** the badges show flame/red, lightning/yellow (twice), clock/orange and hourglass/purple, with computed colours `rgb(106,27,154)` purple and ink `rgb(62,39,35)`. The tab reads "ENDING SOON" with the count 5, and its `aria-label` is "Ending soon deals (5)". The panel heading is "ENDING SOON", "Close ending soon deals" exists, and the first badge is Last Chance!. **R12 grep failed at first:** two comments in `lib/promotion-placement.ts` (lines 6 and 19) also matched. They were reworded in the fix commit, and the grep now matches only the `URGENCY_BADGES` label. |
| R13 | Pass | Unit. **In the browser, in a fresh session after answering the cookie banner with Essential Only:** on `/categories` the panel stayed closed (`aria-expanded="false"`). Then on `/` it opened by itself (`data-offers-open`, Deal 1 of 5). |
| R14, R15 | Pass | **Preview HTML:** on Aheed the order is WhatsApp banner → `data-ending-soon` (A, C, B, D, E with matching badges) → `data-all-deals` (G, F) → New Arrivals. There are no codes and no store name inside the sections. **SriMart** (`Host: srimart.localhost:8787`) has no community URL, so the banner renders nothing. The sections follow "Shop by department" and come before Value Bundles, with no store name. **Widths:** at 1280 px the row scrolls and the page has no sideways overflow. At 768 px (headless screenshot) All deals is two columns and the row scrolls. At 390 px All deals is one column and the row scrolls. |
| R16 | Pass | The privacy page and its test read "Ending Soon panel". |
| R17 | Pass | Staff guide 2.35.0 states the four consumer-law points and has "How many deals show, and where". Its numbers match the code: 12 = `HERO_PROMOTION_LIMIT`, default 10, range 1–20. Store-admin guide 2.32.0 has the setting. `kms:validate` exits 0, and the `kms/site-internal` build passes (447 pages). |
| R18 | Pass | The CHANGELOG `[Unreleased]` entry names `#1896`. |
| R19 | Pass | `git diff --name-only origin/staging` has no `wrangler` path; its only `prisma/` paths are `schema.prisma` and the R20 migration. |
| R20 | Pass | The SQL is one `ALTER TABLE … ADD COLUMN "endingSoonMaxDeals" INTEGER NOT NULL DEFAULT 10`. It was applied to dev by the owner (`migrate deploy` printed the `ep-withered-wildflower` host and applied only this migration). A read-only dev query shows the column at 10 on all 90 rows. |
| R21 | Pass | The clamp tests: 0→1, 21→20, 5.7→5, `NaN`/null/undefined→10. |
| R22 | Pass, partly in browser | The action tests: 0, 21, "abc", 2.5 and empty are refused with the R22 text; 1, 12 and 20 are saved; a non-ADMIN is refused. On preview, `/staff/storefront` renders the "Ending Soon deals" section with `<input type="number" min="1" max="20" step="1" value="10">` and the exact help text. The limit's **effect** was checked by setting 2 in the database: the panel returned A and C; the row showed A and C; All deals showed B, D and E (badged), then G and F. **Not exercised:** saving the field through the staff page in a browser (the action is unit-tested only). |
| R23 | Pass | The component test. On preview the home page had slides "1 of 3", "2 of 3", "3 of 3", the last being `data-more-deals` with the R23 text, "See all deals" linking to `/categories#all-deals`, and the dot "Go to More Deals". In the browser, the dot showed the card with its link focusable (`tabIndex` 0). |
| R24, R25 | Pass | The service test, plus the limit-2 preview run above. **`#all-deals` jump** at 1280 px: the "All deals" heading landed at 117 px, below the sticky header's 89 px bottom. |
| R26 | Pass | The routes test: `/categories` is a widget route and not an auto-expand route. |
| SC-1 | Unverified | Staging only, after the merge. |

**Not verified here:**
- The panel itself at phone and tablet widths. The browser window could not be resized, and the page refuses framing (correctly), so the 390 and 768 px checks are headless screenshots of `/categories` only.
- Exact page overflow at 390 px. Headless Chrome clips the right edge of every page at that width, `/help` included, so it can't be measured with this tool.
- Saving the setting through the browser.

All three belong in SC-1 on staging, on a real phone.

**Finding (not a spec failure):** on the yellow "Flash Deal!" and "Hurry, Ends Soon!" badges, the
yellow lightning icon (Noto `high-voltage`) is hard to see against the yellow background. The text
passes 4.5:1 and the icon is decorative, so R10 and R11 hold, but it looks weak. A different icon
or background for those two tiers is an owner design call, not a fix here.
