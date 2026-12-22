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

Not yet run.
