# Ending Soon tab and panel on the home page only (build notes)

Issue `#1906`.
- **Where:** worktree `E:\GitRepositories\shoplocal-wt-1889`, branch
  `feature/1906-ending-soon-home-only`, off `docs/1904-post-ship`, which is `origin/staging`
  `734e5b94` plus the #1904 post-ship docs carried forward.
- **Release:** owner decision, 22 Dec: this ships in this release. There is no migration.

## What changed and why

- **`lib/promotion-widget-routes.ts`:** `isWidgetRoute` and `isAutoExpandRoute` both return
  `pathname === "/"`. That alone moves the tab and panel to the home page. `PromotionWidget`
  already renders nothing, and fetches nothing, when `isWidgetRoute` is false, so no component
  logic changed. Only its header comment was updated.
- **`tests/promotion-widget-routes.test.ts`:** rewritten for the new rule. These assertions
  **deliberately changed**: `/categories`, departments, `/search`, products and bundles were
  "shows" and are now "hides", because the owner changed the rule. It also adds `//` and keeps the
  subset rule.
- **Docs:**
  - shopper guide 1.20.0 (the Ending Soon bullet);
  - staff guide 2.38.0: the Ending Soon description, the "opens by itself" paragraph, #1872/#1896
    sanity steps 4 and 8, and #1904 step 7 ("on the home page");
  - design system 1.33.0 (the layer-order note).

## Decisions taken during the build

- **Kept two functions.** Both now say the same thing, but `PromotionWidget` reads them for different
  purposes (render vs open by itself), and a later change may split them again.
- **The Shop page row is untouched.** It is server-rendered by `app/(storefront)/categories/page.tsx`
  and never used these functions.

## Deviations from the spec

None.

## Known-shaky areas

- **Search and department pages:** shoppers who arrive from a search engine on a department or
  product page no longer see Ending Soon deals until they visit home or the Shop page. That is the
  owner's choice, noted for the staging check.
- **`tests/consistent-cards.test.tsx`'s panel test** mocks `usePathname` as `/`, so it still covers
  the panel. Validation should confirm on preview that `/categories` and a product page make no
  `/api/promotions/widget` request.
