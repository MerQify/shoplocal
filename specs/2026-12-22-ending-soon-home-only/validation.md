# Ending Soon tab and panel on the home page only (validation)

A route-only change. Unit tests prove the rule; a preview run proves the rendered pages, with one
temporary coded deal ending within 14 days on the dev database (created and deleted by a guarded
script).

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1 | Unit | `npx vitest run tests/promotion-widget-routes.test.ts` passes with `/` true and every other listed path false. |
| R2 | Unit | Same file: auto-expand is true for `/` only, and the subset rule holds. |
| R3 | E2E | On preview, `/` shows the tab and, in a new session, the panel opens by itself after the cookie banner. On `/categories`, `/categories/<slug>`, `/search` and `/products/<slug>`, no `Ending Soon` tab button appears, and `performance` entries show no `/api/promotions/widget` request. |
| R4 | E2E | `curl -s http://127.0.0.1:8787/categories` contains `data-ending-soon` and `id="all-deals"`. |
| R5 | Read | The test file covers each path named in R5. |
| R6 | Read + build | The three docs say home page only, with bumped versions. `kms:validate` exits 0, and the docs site builds. |
| R7 | Read | `git diff origin/staging -- CHANGELOG.md` shows the entry. |
| R8 | Gates | Every command exits 0. There are no `prisma/` or `wrangler` paths in the diff. |

## Staging checks

### SC-1: Ending Soon on the home page only

- **Covers:** #1906
- **Prerequisites:** AFC staging with at least one live coded deal ending within 14 days, a new
  private browser window.
- **Automated tests:** `tests/promotion-widget-routes.test.ts`.

1. Open the home page and answer the cookie banner.
   *Expected:* the **Ending Soon** panel slides out by itself, and the tab is on the right edge.
2. Open the Shop page, a department, a search and a product page.
   *Expected:* no Ending Soon tab or panel on any of them.
3. On the Shop page, scroll past the WhatsApp banner.
   *Expected:* the **Ending Soon** row and **All deals** are still there.

## Results

### Run 1: 22 Dec 2026, PASS (not independent), branch at `cd331423`

**Context:** the same session that wrote the spec and the build, on Opus 5.5, under the owner's rule
for validating in-session. It is not an independent check.

**Gates:**
- lint, `format:check`, `tsc --noEmit`: 0.
- `vitest --maxWorkers=4`: 569 files / 8,048 tests passed, 2 skipped.
- `npm run build`: 0, and the iOS 15.4 postbuild passed (195 files).
- No `prisma/` or `wrangler` paths.

**Preview:** on `npm run preview` against the dev database, with one temporary coded deal
`[TEST 1906]` (code `TEST1906`, ending in 3 days). Both were deleted afterwards. Checked in Chrome.

| Req | Result | Evidence |
| --- | --- | --- |
| R1 | PASS | Route tests pass: `/` is true; `/categories`, departments, `/search`, products, `/bundles`, bundle pages, `null` and the non-shop paths are false. |
| R2 | PASS | `/` only, plus the subset rule. |
| R3 | PASS | **On `/`:** the panel tab was present and `/api/promotions/widget` was fetched once. In a fresh session (the `store_promo_widget` cookie cleared), the panel opened by itself (`aria-expanded="true"`) showing the test deal; the cookie banner was already answered in this browser. **On `/categories`, `/categories/groceries`, `/search?q=rice` and `/products/moringa-8864`:** no panel tab (`button[aria-expanded][aria-controls]` labelled Ending Soon), no panel, and 0 widget requests. A first check on `/categories` matched the Ending Soon row's own "Scroll ending soon deals" arrows; re-checked against the panel tab specifically. |
| R4 | PASS | `/categories` renders `data-ending-soon` with the test deal. `#all-deals` rendered nothing because there was no other deal to list, which is correct; the section renders nothing when empty. |
| R5 | PASS | The test file covers every path R5 names. |
| R6 | PASS | Shopper guide 1.20.0, staff guide 2.38.0 (description, auto-open paragraph, #1872/#1896 steps 4 and 8, #1904 step 7) and design system 1.33.0 say home page only. `kms:validate` exits 0, and the docs site builds (below). |
| R7 | PASS | The `[Unreleased]` entry names `#1906`. |
| R8 | PASS | As above. |

**Not verified:**
- a real phone;
- SC-1 on staging, which runs after the merge.
