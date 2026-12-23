# Ending Soon tab and panel on the home page only (requirements)

Issue `#1906`.

R1. `isWidgetRoute(pathname)` in `lib/promotion-widget-routes.ts` is `true` for `/` only. It is
`false` for:
- `/categories` and every `/categories/…` page;
- `/search`;
- product pages, `/bundles` and bundle pages;
- `null`, and every other path.

R2. `isAutoExpandRoute(pathname)` is `true` for `/` only, and `false` for everything else,
including `null`.

R3. On any page other than `/`, `PromotionWidget` renders no tab and no panel, and makes no request
to `/api/promotions/widget`. On `/` its behaviour is unchanged:
- it opens by itself once per browser session, after the cookie banner is answered;
- swipe, Previous/Next, Hide this deal, Escape and Quick View all work as before.

R4. The Shop page (`/categories`) still renders the Ending Soon row (`data-ending-soon`) and All
deals (`#all-deals`) for the same visitor.

R5. `tests/promotion-widget-routes.test.ts` asserts R1 and R2, including `/categories`,
`/categories/<slug>`, `/search`, `/products/<slug>` and `/bundles/<slug>` as `false`, and the
subset rule (auto-expand implies widget route).

R6. Docs that list where the tab and panel appear say "home page only":
- `docs/shopper-help/shopping-guide.md`, the Ending Soon bullet;
- `docs/staff-playbook/staff-tabs-guide.md`, the Ending Soon description, the "opens by itself"
  paragraph, and the #1872/#1896 and #1904 sanity-check steps that open the tab elsewhere;
- `specs/design-system.md`, the layer-order note on where the widget opens by itself.

Each is version-bumped. `kms:validate` exits 0, and the `kms/site-internal` build passes.

R7. `CHANGELOG.md` has an `[Unreleased]` entry naming `#1906`.

R8. These all pass:
- `lint`, `typecheck`, `format:check`;
- `npx vitest run --maxWorkers=4`;
- `npm run build`, with the iOS 15.4 postbuild.

There is no `prisma/` or `wrangler` change.
