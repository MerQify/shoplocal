# Multi-theme storefronts (validation)

> **Testing strategy (lean 80/20).** Unit tests cover the registry and the two server actions, where
> the logic is. Everything that renders is checked against the real app under `npm run preview`
> (the WASM engine does not load under `npm run dev`) for **two vendors**, because a check that
> passes against Aheed's colours can false-positive. CI, not local output, is the ground truth for
> the gate rows.

Before any Prisma CLI command, check `DIRECT_URL` and `DATABASE_URL` **one at a time** (`CLAUDE.md`,
`#1198`), and prefix with `env -u DIRECT_URL -u DATABASE_URL` if either is set. Print the host only.

"Baseline" means a build of `origin/staging` (a throwaway worktree, `npm ci`, `npm run build`,
`npm run preview`). Capture its pages **before** the slice's build replaces the preview.

| Req | How to verify |
|---|---|
| R1 | `npx vitest run lib/themes/registry.test.ts` passes. Read the test: it names all seven fallback inputs and the three pass-through keys, and asserts all three statuses are `AVAILABLE`. |
| R2 | Same test file asserts `supportsModifiers === false` for every theme. `grep -n -B2 -A2 supportsModifiers lib/themes/types.ts` shows the comment naming `#1925`. |
| R3 | `git diff --name-only --diff-filter=A origin/staging...HEAD -- prisma/migrations/` lists exactly one `migration.sql`. Compare its folder name with `git ls-tree --name-only origin/staging prisma/migrations/ \| sort \| tail -1` (fetch first): it must sort later. `grep -nvE '^\s*(--\|$)' <file> \| grep -vE '^[0-9]+:\s*(CREATE TYPE\|ALTER TABLE "VendorConfig" ADD COLUMN\|ADD COLUMN)'` prints nothing. The continuation lines of a multi-column `ALTER` start `ADD COLUMN`, and the anchors avoid the `ON UPDATE` trap. Read the file for the two enums' values and the six columns' types, `NOT NULL` and defaults. |
| R4 | `git grep -nwE 'cardStyle\|headerStyle\|showFeaturedRail\|CardStyle\|HeaderStyle' -- prisma/schema.prisma app components features lib docs/store-admin-guide ':!app/(admin)/staff/runbook/docs.ts'` prints nothing. The search is scoped to those directories on purpose, because the spec folders quote the names. It excludes the generated KMS index, which embeds this spec's own text (the `#539` trap; narrowed at `/document`, 2026-12-26). |
| R5 | Owner step (auto mode blocks `migrate deploy` even on dev). Hand over `! env -u DIRECT_URL -u DATABASE_URL npx prisma migrate deploy`, after confirming that `.env`'s `DIRECT_URL` host is the dev host. Then a read-only `npx tsx` script, via `getPrisma()`, that selects `activeThemeKey`, `fontPreset`, `heroStyle` and the three toggles from every `VendorConfig` row prints values for every row, all `classic-grocery` / `POPPINS`. |
| R6 | `npx vitest run tests/repository-purity.test.ts tests/repository-client-injection.test.ts` passes. `npm run typecheck` passes with the six fields read in `app/(admin)/staff/themes/page.tsx`. |
| R7 | For the baseline and then the slice, under preview as Aheed: `curl -sS <base>/ \| node -e "<strip>"` > `before.txt` / `after.txt`. The strip deletes `<script>…</script>` and `<style>…</style>`, then all tags, decodes `&amp;`, and collapses whitespace. `diff before.txt after.txt` prints nothing. Repeat for `/categories`. A difference that comes only from data changing between the two runs (a promotion expiring) is re-run, not passed. |
| R8 | `cat components/themes/*/index.ts` shows `HomePage`, `Header` and `Footer` in each. `git grep -nE "(classic-grocery\|modern-grocery\|restaurant)['\"]" -- 'app/(landing)/page.tsx'` prints nothing. A unit test (or a read of `resolve.ts`'s return type) shows exactly `key`, `HomePage`, `Header` and `Footer`. `components/themes/classic-grocery/ClassicHomePage.tsx` exists. |
| R9 | Set Aheed's `activeThemeKey` with the Apply button (R13), or with a dev-only `npx tsx` update through `updateVendorConfig`. `curl -sS <aheed>/ \| grep -c 'data-theme-nav="category-bar"'` prints ≥1. The links inside it match the count of top-level categories from `getCategoryRepository().listTopLevel()`. Repeat with `restaurant` and `menu-sections`. Confirm the header's search input, account link and basket button are in the same HTML. |
| R10 | `grep -n "preload" app/layout.tsx` shows `preload: false` on the four non-Poppins families. `curl -sS <aheed>/ \| grep -oE '<link[^>]+rel="preload"[^>]+as="font"' \| wc -l` gives the same number for the baseline and the slice. |
| R11 | `curl -sS <aheed>/ \| grep -oE 'data-theme="[^"]+"\|data-font="[^"]+"'` shows the stored values. With `fontPreset` = `INTER`, open `/` in Chrome (claude-in-chrome) and evaluate `getComputedStyle(document.querySelector('h1')).fontFamily`: it begins with Inter's next/font family name (Inter's generated family string, e.g. `"Inter", "Inter Fallback"`). `git grep -n 'data-font' -- 'app/(admin)'` prints nothing. Reset `fontPreset` to `POPPINS` afterwards. |
| R12 | `npx vitest run tests/staff-nav-parity.test.ts tests/operator-doc-coverage.test.ts tests/page-container.test.ts` passes. `curl -sS -i <aheed>/staff/themes \| head -1` while signed out shows a redirect, and its `location` header contains `/login`. Signed in as the demo STAFF (non-admin) account, the body contains the `PanelRefusal` title. Repeat for `/staff/themes/preview/modern-grocery`. |
| R13 | Signed in as the demo admin, `curl` `/staff/themes`: the HTML contains each manifest's label, exactly one "Active" badge (on the active theme), and Apply controls for the other two only. |
| R14 | `npx vitest run tests/theme-actions.test.ts` passes. Read it: it covers refusal (401 and 403), an unknown key, an unknown `fontPreset`/`heroStyle`, the exact `{ activeThemeKey }` payload, and that the settings payload's keys are a subset of the six. `git grep -nE 'getPrisma\|Repository\(\)' -- features/admin/themes.ts` prints nothing (writes go only through `updateVendorStorefrontConfig`). |
| R15 | The registry test asserts the three `settings` lists. With each theme active in turn, curl `/staff/themes` as admin: the form's `name="…"` attributes are exactly that theme's settings (plus `activeThemeKey` if sent hidden). The action test asserts that a theme's out-of-list settings are absent from the payload. |
| R16 | As admin, curl `/staff/themes/preview/classic-grocery`, `/modern-grocery` and `/restaurant`. Each contains `data-theme="<key>"` and markup only that theme's `HomePage` emits (for example, R9's `data-theme-nav` is absent, because the header is not shown, but modern's category grid and restaurant's menu-section cards are present), plus an inline style carrying the store's brand colour values. `/staff/themes/preview/nope` returns 404. `grep -ciE '<iframe\|>Mobile<'` on each page prints 0. The page shows the header/footer note and the phone note. |
| R17 | Read `lib/themes/registry.ts`'s `description` and `highlights` against `plan.md`'s Scope bullets for each theme. Each sentence maps to a rendered element. `git grep -niE 'product card\|quick-add card\|mobile bar\|item card\|modifier\|prep time' -- lib/themes/registry.ts \| grep -vE ':[0-9]+:\s*(\*\|//)\|supportsModifiers'` prints nothing. The filter drops comment lines and the `supportsModifiers` field name, so only shopper-facing copy is searched (narrowed at `/document`, 2026-12-26). |
| R18 | ``git grep -nE "[\"'`>][^\"'`<]*(Aheed\|SriMart)" -- components/themes 'components/staff/Theme*'`` prints nothing. It matches a vendor name inside a string or JSX text only, so code comments are out of scope (narrowed at `/document`, 2026-12-26). Read every literal string in `components/themes/*/*HomePage.tsx`: each claim either renders from a profile field or sits inside a conditional on a vendor flag or field. `npx vitest run tests/vendor-neutral-copy.test.ts` passes. |
| R19 | Set SriMart to `modern-grocery`, then `restaurant`. `curl -sS -i` on SriMart's `/` returns 200, and the body contains neither the storefront error-state text nor Aheed's brand hex values, but does contain SriMart's (read them from its `VendorBranding` row). Reset SriMart to `classic-grocery`. |
| R20 | For each theme active on Aheed: `npx tsx scripts/verify-mobile-layout.ts --base <aheed> --path / --widths 360 --measure '[data-theme-nav] a'` reports no horizontal overflow, and each measured box is at least 44px high (for classic, no `[data-theme-nav]` exists; check overflow only). The tap-targets class test is a guard, not this requirement. |
| R21 | With `restaurant` active on Aheed: `npx tsx scripts/verify-mobile-layout.ts --base <aheed> --path /categories --widths 390 --add-first --then /cart` shows the cart with one line. `curl -sS -i <aheed>/checkout \| head -1` shows 200, or the same redirect the baseline gives. Reset Aheed to `classic-grocery`. |
| R22 | `npm run build` exits 0 and its output includes the `check-client-syntax` pass line. CI's build job is green. |
| R23 | Read the admin guide section against the real controls on `/staff/themes` (R13, R15, R16). Each sentence maps to a control. `grep -n "Storefront themes" specs/architecture.md` and `grep -n -i "font preset" specs/design-system.md` each find the new text. `npm run kms:validate`, then `npm run kms:assemble:internal && (cd kms/site-internal && npx next build --webpack); echo $?` prints 0, read directly rather than through a pipe. |
| R24 | `gh issue view 1925 --comments` shows a comment linking four issues. For each, a GraphQL `node` query on its project item shows project #3 (not `gh project item-list`, which lags writes). |
| R25 | `git diff origin/staging...HEAD -- CHANGELOG.md` adds an entry under `## [Unreleased]` containing `#1925`. |
| R26 | `npm run lint`, `npm run typecheck` and `npm run format:check` exit 0. Then, with nothing else running, `npx vitest run --maxWorkers=4` exits 0 with the full file count. CI's quality checks are green on the PR. |

## Staging checks

### SC-1: Default storefront unchanged

- **Covers:** #1925
- **Prerequisites:** Aheed staging and SriMart staging, signed out. No theme changed yet.
- **Automated tests:** `lib/themes/registry.test.ts`

1. Open each store's home page.
   *Expected:* exactly as before the release: the hero with promotions, the "Shop by department"
   strip and the three trust cards. **Fail** if a bar of category links appears under the header.

### SC-2: Apply and preview Modern Grocery

- **Covers:** #1925
- **Prerequisites:** the demo store admin account for Aheed staging (password from the owner).
- **Automated tests:** `tests/theme-actions.test.ts`

1. Signed in as the store admin, open `/staff/themes`.
   *Expected:* three theme cards. Classic Grocery shows "Active" and no Apply button. The other two
   show Preview and Apply theme. The settings section shows only Font preset.
2. Click Preview on Modern Grocery.
   *Expected:* a "Preview: Modern Grocery" bar with Back and Apply theme, a note that the header and
   footer are not shown, and below it the store's own categories in a "Shop by category" grid in the
   store's colours. **Fail** if it shows placeholder names such as "Category 1".
3. Click Apply theme, then open the home page in a private window.
   *Expected:* a bar of category links under the header, and the Modern Grocery homepage.
4. Back on `/staff/themes`, set Hero style to Compact and save.
   *Expected:* "Theme settings saved." and a shorter hero on the home page.

### SC-3: Restaurant theme keeps the basket and checkout working

- **Covers:** #1925
- **Prerequisites:** as SC-2, plus the demo customer account.
- **Automated tests:** `tests/theme-actions.test.ts`

1. Apply Restaurant & Takeaway on `/staff/themes`, then as the customer open the home page.
   *Expected:* a bar of menu-section links under the header, and "Explore the menu" cards for the
   store's categories.
2. Open a category, add a product, open the basket, then go to checkout.
   *Expected:* the product is in the basket and checkout loads as normal.
3. On a phone, open the home page.
   *Expected:* no sideways scrolling, and the menu-section links are easy to tap.

### SC-4: Put it back

- **Covers:** #1925
- **Prerequisites:** as SC-2.

1. Apply Classic Grocery on `/staff/themes`, and set Font preset back to Poppins.
   *Expected:* the home page is the classic storefront again, and the products, prices and
   promotions are the same as before SC-2.

## Results

### Run 1 — 25 Dec 2026 — FAIL (not independent), branch at `78a5a5bf`

Same session and model as the build (Opus 5.5), on the owner's instruction. It is **not
independent**. Full `vitest --maxWorkers=4`: 10 files / 13 tests failed. Three of them (slot
booking, express SLA, slot capacity) were a stale generated Prisma client in the worktree: it was
generated before the three dead columns were removed. After `npm run db:generate`, 7 files / 10
tests failed for real, on three defects, all fixed in `10d36282`:

- Five tests read `app/(landing)/page.tsx` for properties that moved to
  `components/themes/home-data.ts` and `classic-grocery/ClassicHomePage.tsx`. They were repointed
  with the same assertions. `halal-claims` now mocks `@/lib/reference-db`, as other render tests
  do, because the resolver's header modules import it.
- `/staff/themes` was missing from the feature catalogue.
- The two new category-image hover scales had no `motion-reduce` variant.

### Run 2 — 25 Dec 2026 — PASS (not independent), branch at `10d36282`

Re-run from the top after the fix, in the same session (Opus 5.5), so it is **not independent**.
Dev database `ep-withered-wildflower`. Preview on `127.0.0.1:8787`: Aheed as `Host: localhost:8787`,
SriMart as `srimart.localhost:8787`. The baseline was a throwaway worktree of `origin/staging`
(`2defae50`) with its own `npm ci` (OpenNext cannot build through a `node_modules` junction:
EPERM). Theme values were set with a dev-only, uncommitted `npx tsx` helper that writes through
`updateVendorStorefrontConfig`. Both vendors were reset to `classic-grocery` / `POPPINS` afterwards.

**Gates:** `lint`, `format:check`, `typecheck`, `kms:validate` and `kms:check-generated` all 0.
`vitest --maxWorkers=4`, run alone: 574 files / 8,180 tests passed, 3 skipped. OpenNext build
(`next build` plus postbuild): 0, with 199 client files parsing on Safari / iOS 15.4.

| Req | Result | Evidence |
| --- | --- | --- |
| R1, R2 | PASS | `registry.test.ts`: three themes, all `AVAILABLE`; the 7 fallback inputs and 3 pass-throughs; `supportsModifiers` false for all three. The comment in `types.ts` names `#1925`. |
| R3 | PASS | One added migration, `20261225120000_…`, later than staging's latest `20261223120000_bonus_period_image`. The anchored statement grep printed nothing. File read: 2 enums with the right values, 6 `NOT NULL` columns with defaults. |
| R4 | PASS (spec note) | No match in `prisma/schema.prisma`, `components/`, `features/`, `lib/` or `docs/store-admin-guide/`. The one match under `app/` is `app/(admin)/staff/runbook/docs.ts`, the generated KMS index, which embeds this spec's own text naming the removed fields (the `#539` trap). The row's scope should exclude that generated file. |
| R5 | PASS | Owner-run `migrate deploy`, after the recovery recorded in `build-notes.md`. Read-only check: the migration table ends at `20261225120000_multi_theme_storefronts`, 6 columns and 2 types exist, and all 133 rows are `classic-grocery` / `POPPINS`. |
| R6 | PASS | `repository-purity` and `repository-client-injection` pass in the full suite; `typecheck` 0. |
| R7 | PASS | The stripped visible text of `/` and `/categories` is **identical** to the baseline for Aheed **and** SriMart. A second baseline capture was identical, so the comparison has no noise. |
| R8 | PASS | Each theme's `index.ts` exports `HomePage`, `Header` and `Footer`. `resolve.ts` returns `{ key, HomePage, Header, Footer }`. The landing page has no theme-key string. `ClassicHomePage.tsx` exists. |
| R9 | PASS | Aheed on `modern-grocery`: one `data-theme-nav="category-bar"` with 22 links, which is "All categories" plus the 21 top-level categories `listTopLevelCategories` returns. On `restaurant`: `menu-sections` with 22 links, and no category bar. Search, account and basket controls are present under both. |
| R10 | PASS | `preload: false` on the four non-Poppins families. Font preloads in `/`: 0 tags and 0 in the `Link` header, for both baseline and slice (the baseline preloads no font either). |
| R11 | PASS | `/` carries `data-theme` / `data-font` with the stored values. Chrome, `fontPreset` = `INTER`: the `<h1>`'s computed `font-family` is `Inter, "Inter Fallback", …`, and 4 Inter faces are `loaded`, so first-use loading works without preload. No `data-font` under `app/(admin)`. |
| R12 | PASS | Signed out: `307`, `Location: /login`, on both pages. `demo-staff`: "Store admins only" on both. Guard tests pass. |
| R13 | PASS | As `demo-store-admin`: three cards, one "Active" (classic), two "Apply theme", three "Preview". |
| R14 | PASS | `theme-actions.test.ts` (refusals 401/403, unknown key/enum, exact `{ activeThemeKey }`, settings payload a subset of the theme columns). No `getPrisma` or `Repository()` in `features/admin/themes.ts`. |
| R15 | PASS | The registry test asserts the lists. The form's inputs per active theme: classic = `fontPreset`; modern = `fontPreset`, `heroStyle` and 3 toggles; restaurant = `fontPreset` and 3 toggles (plus the hidden `activeThemeKey`). |
| R16 | PASS | All three previews return `200`, each with its own homepage: classic's "Shop by department", modern's `category-grid`, restaurant's `menu-cards`. Each has a wrapper with the store's `--color-*` values, `data-theme` and `data-font`. No `data-theme-nav`, `<iframe>` or Mobile button. Both notes are present, and exactly one `<main>`. The active theme (restaurant) shows "Active" in place of Apply. `/staff/themes/preview/nope` returns `404`. |
| R17 | PASS (spec note) | The registry test asserts the copy has none of the forbidden phrases. The row's grep matches only the registry's explanatory comment and the field name `supportsModifiers` (the P4a trap), not any description or highlight. |
| R18 | PASS (spec note) | No vendor name in rendered copy. The grep matches three historical comments carried verbatim from the old landing page. Claims come from `copy.ts` and profile fields, and hide when unset. `vendor-neutral-copy` passes. SriMart rendered in both themes shows no halal, grocery or "fresh" text. |
| R19 | PASS | SriMart on `modern-grocery` and on `restaurant`: `200`, the right `data-theme` and `data-theme-nav`, no error state, and `--color-brand-green:#1e88e5` (SriMart's) rather than Aheed's `#3ea5e6`. |
| R20 | PASS | `verify-mobile-layout --widths 360`, Aheed, for each theme: `documentScrollWidth` 360 = viewport. On modern and restaurant all 22 bar links are at least 44px, and no displayed tap target is under 44px on any of the three. |
| R21 | PASS (method note) | `--add-first` found no Add button under **classic too**: every first card is out of stock in the dev data, which is a data fact, not this slice. In Chrome with `restaurant` active, MORINGA was added from its product page: the header said "Cart, 1 items", `/cart` listed it inside `data-theme="restaurant"`, and `/checkout` returned `200`. |
| R22 | PASS | Build 0, with the `check-client-syntax` pass line (199 files). |
| R23 | PASS | The admin guide matches the controls (R13, R15, R16). The "Storefront themes" section and "Font presets" are present. `kms:validate` and `kms:check-generated` pass, and so do `kms:assemble:internal` and the `kms/site-internal` build, run after this edit. |
| R24 | PASS | `#1926`–`#1929`, linked from a `#1925` comment. Each is on project #3 (P10, Backlog), confirmed by a GraphQL `node` query at filing. |
| R25 | PASS | `CHANGELOG.md` `[Unreleased]` entry naming `#1925`. |
| R26 | PASS | See Gates. CI is the authority at `/ship`. |

**Spec-wording notes, for `/document` rather than `/fix`:** the greps in R4, R17 and R18 match the
generated KMS index, an explanatory comment and verbatim historical comments. Each should be
scoped to the surface that would hold the defect, as `sdd-workflow` asks. Done at `/document`
(2026-12-26): each row above now names its narrower scope, and all three print nothing on `6a4b0f6`.
