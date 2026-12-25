# Multi-theme storefronts (build notes)

Worktree: `E:\GitRepositories\shoplocal-wt-1925`, branch `feature/1925-multi-theme`, cut from
`origin/staging` at `2defae50`. Spec commit `c4ea0762`, build commit `897261bb`. The starting code
was another session's uncommitted work, preserved as `a67a131f` on `feature/multi-theme-foundation`
in the main checkout. Its new files were checked out of that commit and its edits to existing files
were applied as a 3-way patch; only the admin guide conflicted, and it was rewritten anyway.

## What changed and why

- **Schema and migration.** `prisma/migrations/20261225120000_multi_theme_storefronts/` (renamed
  from `20261223165000_multi_theme_foundation`) adds two enums and six `VendorConfig` columns.
  Before reshaping it, a read-only query on dev (`ep-withered-wildflower`) showed the old migration
  was never applied: the latest applied is `20261223120000_bonus_period_image`, and there were no
  theme columns or enum types. **Applied to dev on 25 Dec 2026 by the owner** (auto mode blocks
  `migrate deploy`). A first attempt ran in the main checkout by mistake (a Windows path in a bash
  `!` command made `cd` fail) and applied the superseded `20261223165000_multi_theme_foundation`.
  A guarded one-off script undid it on dev only. It refused to run unless the host was
  `ep-withered-wildflower` and every row held the defaults, and in one transaction it dropped the 9
  columns and 4 types and deleted that `_prisma_migrations` row. The slice's migration then applied
  from the worktree. A read-only check afterwards: the migration table ends at
  `20261225120000_multi_theme_storefronts`, exactly the 6 columns and 2 types exist, and all 133
  `VendorConfig` rows are `classic-grocery` / `POPPINS`. The superseded migration still exists on
  `feature/multi-theme-foundation` in the main checkout, so do not run `migrate deploy` there.
- **`lib/themes/`.** `types.ts` lost `CardStyle`/`HeaderStyle` and gained `ThemeSettingKey` and
  the manifest's `settings`. `registry.ts` has rewritten copy. `form.ts` holds the option metadata:
  the hero style labels now describe three real shapes, and the toggle descriptions say where each
  section appears.
- **`features/admin/themes.ts`.** `updateThemeSettings` builds its payload only from the active
  theme's `settings` (R15). `applyStorefrontThemeLayout` writes `{ activeThemeKey }`. Revalidation
  is `"/"` (layout) plus `/staff/themes`; the layout revalidation already covers every route.
- **`components/themes/`.** `home-data.ts` (`loadThemeHomeProps`) is the landing page's old data
  load, moved verbatim, so the landing page and the staff preview give every theme identical props.
  `classic-grocery/ClassicHomePage.tsx` is the old landing-page body, moved verbatim (only
  `CDN_BASE_URL` became the `cdnBaseUrl` prop). `copy.ts` holds the shared dietary-badge and
  delivery-line helpers. `resolve.ts` returns exactly `key`, `HomePage`, `Header` and `Footer`.
  Every `HomePage` returns a **fragment**: the caller owns `PageContainer`, so each page has one
  `<main>`, and `tests/page-container.test.ts` still sees the returned element.
- **Preview.** `app/(admin)/staff/themes/preview/[themeKey]/page.tsx` renders the theme's
  `HomePage` inside a `brandStyle` + `data-theme` + `data-font` wrapper.
  `components/staff/ThemePreviewShell.tsx` (the mock) is deleted, and
  `components/staff/ThemePreviewToolbar.tsx` replaces it.
- **Fonts.** `preload: false` on the four non-default families in `app/layout.tsx`.
- **Docs.** The admin guide's Themes section was rewritten,
  `specs/architecture.md` gained "Storefront themes (`#1925`)", and `specs/design-system.md`
  Typography gained "Font presets". CHANGELOG has the Gate 4 entry.
- **Follow-ons (R24)**: `#1926` theme-specific product surfaces, `#1927` item options, `#1928` ASAP
  ordering, `#1929` pause ordering. All are on project #3 (P10, Backlog) and linked from a `#1925`
  comment.

## Decisions taken during the build

- **The non-classic homepages are async server components that fetch their own categories and
  feedback.** That is the same pattern the classic page uses through its two `Suspense` children.
  The rejected alternative, loading every theme's data in the page, would make the landing page
  know each theme's needs.
- **Split hero hides the deals strip** (modern-grocery), because the carousel already shows the same
  promotions.
- **Dietary badges are a plain list, not links.** They used to be links to `/categories` with no
  filter, which looked like a filter and wasn't, and they were below the 44px tap floor.
- **No "view all" link on the promo strip.** It linked to `/bundles`, but the strip shows every kind
  of promotion.
- **A delivery line with no locality is hidden**, instead of reading "Delivery across " with a blank
  (`components/themes/copy.ts` `deliveryLine`). The classic homepage keeps its existing behaviour,
  untouched (R7).
- **Trust-strip wording matches the classic homepage** ("Card payments by Stripe", "Status changes
  by email"). The earlier "Encrypted card payments" and "Live status notifications" claimed more
  than the classic page does.
- **Preview data-loading uses `fetchVendorProfile(auth.vendorId)`.** The other inputs (promotions,
  delivery rules) still resolve from the request host. That is the same vendor on a vendor host,
  but on a host where the signed-in admin's vendor differs from the host's vendor, the
  promotions would be the host's.

## Deviations from the spec

- **The category and menu bars are not sticky.** `plan.md` was updated in the same build commit
  under "Corrections made at Build": the header pins its own rows at `top-0` (`#960`), so a sticky
  bar slid under it. No requirement asserted stickiness. R9 and R20 measure presence and tap size.
- **`heroStyle`'s three values now render differently** (in `a67a131f` `SPLIT_PROMO` and
  `FULL_BLEED` were identical). This is recorded in the same `plan.md` section; it is R4's intent
  applied within one setting.
- **`ThemeCapabilities` lost `supportsQuickAdd` and `supportsStoreSelector`.** Nothing read either,
  and "store selector" described a multi-branch feature that does not exist. R2 constrains only
  `supportsModifiers`.

## Known-shaky areas

- **R7 (classic text unchanged) has not been run.** The body was moved verbatim by script, then
  reformatted by Prettier. The risk is the dedent/reformat, not the logic. Run the before/after
  text diff for real.
- **The preview's promotions and delivery rules come from the request host, not the admin's
  vendor** (see Decisions). Check on a vendor host.
- **Async `HomePage`/`Header` typing in `resolve.ts`** is a hand-written function-type union, not
  `ComponentType`. It typechecks, but a future theme with an extra required prop would fail there
  first.
- **Fonts with `preload: false`**: confirm that Inter actually loads on first use under preview
  (R11), and that the non-Poppins `@font-face` CSS is still emitted.
- **Nothing has run against the app yet** (the migration is on dev, R5): no preview checks (R7,
  R9, R10, R11, R16, R19-R21). The full `vitest` suite (R26) has not run either. So far only
  targeted tests ran: 11 files / 315 tests, plus lint on the changed files, `typecheck`,
  `format:check` and `build`, all green.
