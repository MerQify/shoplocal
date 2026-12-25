# Multi-theme storefronts (requirements / acceptance criteria)

This closes `#1925`. A store chooses one of three storefront themes on `/staff/themes`: a different
header and homepage, a font preset and per-theme homepage settings, with a real preview. Catalogue,
basket, checkout, accounts and payments do not change. The starting code is commit `a67a131f`;
`plan.md` lists the gaps in it that these requirements close. "Under preview" means `npm run preview`
against the dev database. "A request as Aheed" or "as SriMart" means a request on that vendor's
preview host.

**Registry and resolver**

R1. `lib/themes/registry.ts` registers exactly `classic-grocery`, `modern-grocery` and `restaurant`,
    each with `status: "AVAILABLE"`. `resolveActiveThemeKey` returns `"classic-grocery"` for `null`,
    `undefined`, `""`, `"unknown-theme"`, `"__proto__"`, `"constructor"` and `"toString"`, and returns
    its input for each of the three keys. `lib/themes/registry.test.ts` asserts all of these.
R2. `capabilities.supportsModifiers` is `false` for all three themes. A registry test asserts this,
    and a comment beside the field says it may be `true` only once item options exist (`#1925`).
R3. The branch adds exactly one directory under `prisma/migrations/`. Its timestamp is later than
    every migration directory on `origin/staging` at the time the PR is opened. Its header comment
    says it is hand-authored and why (`#895`). Every SQL statement in it starts with `CREATE TYPE`
    or `ALTER TABLE "VendorConfig" ADD COLUMN`. Together they create the enums `FontPreset`
    (`POPPINS`, `PLUS_JAKARTA`, `INTER`, `DM_SANS`, `PLAYFAIR_DISPLAY`) and `HeroStyle`
    (`SPLIT_PROMO`, `FULL_BLEED`, `COMPACT_BANNER`), and add exactly six columns, each `NOT NULL`
    with a default: `activeThemeKey` TEXT `'classic-grocery'`, `fontPreset` `'POPPINS'`, `heroStyle`
    `'SPLIT_PROMO'`, and `showPromoStrip`, `showDietaryBadges`, `showTrustStrip` BOOLEAN `true`.
R4. No setting that nothing reads survives. `prisma/schema.prisma` declares no `cardStyle`,
    `headerStyle` or `showFeaturedRail` field and no `CardStyle` or `HeaderStyle` enum. A
    whole-word search for `cardStyle`, `headerStyle`, `showFeaturedRail`, `CardStyle` or
    `HeaderStyle` across `app/`, `components/`, `features/`, `lib/` and
    `docs/store-admin-guide/` finds nothing.
R5. The migration applies to the dev database with `prisma migrate deploy`. Afterwards, a read-only
    query shows the six columns on `"VendorConfig"`, and every existing row has `activeThemeKey` =
    `'classic-grocery'` and `fontPreset` = `'POPPINS'`.
R6. `VendorProfile` in `lib/repositories/vendor.ts` exposes the six fields, and `updateVendorConfig`
    accepts them. `tests/repository-purity.test.ts` and `tests/repository-client-injection.test.ts`
    pass.

**Storefront rendering**

R7. With `classic-grocery` + `POPPINS` (the default), the visible text of `/` and `/categories` for
    Aheed under preview is identical to the same pages built from `origin/staging`. This is compared
    after stripping tags, scripts and styles and collapsing whitespace.
R8. Each of `components/themes/classic-grocery/`, `modern-grocery/` and `restaurant/` has an
    `index.ts` exporting `HomePage`, `Header` and `Footer`. `resolveThemeComponents` in
    `components/themes/resolve.ts` returns an object whose keys are exactly `key`, `HomePage`,
    `Header` and `Footer`. `app/(landing)/page.tsx` renders the homepage through
    `resolveThemeComponents(...).HomePage` and contains no comparison against a theme key string.
    The classic homepage body lives in `components/themes/classic-grocery/ClassicHomePage.tsx`.
R9. With `modern-grocery` active, `/` for Aheed under preview contains the category pill bar (an
    element carrying `data-theme-nav="category-bar"`) with one link per top-level category. With
    `restaurant` active, it contains `data-theme-nav="menu-sections"` the same way. Under both, the
    canonical header's search, account and basket controls are present.
R10. `app/layout.tsx` loads the five font families through `next/font/google`, and only Poppins has
    preloading on. The number of `<link rel="preload" … as="font">` tags in `/` for Aheed under
    preview equals the number in `/` built from `origin/staging`.
R11. The storefront wrapper in `components/layout/StorefrontChrome.tsx` carries
    `data-theme="<resolved key>"` and `data-font="<fontPreset>"`. With `fontPreset` = `INTER`, the
    computed `font-family` of the `<h1>` on `/` begins with Inter's next/font family name. No file
    under `app/(admin)/` sets `data-font`.

**Staff panel**

R12. `/staff/themes` is registered once, in `components/staff/nav-items.ts`, with the tier that
    matches `requireVendorRole("ADMIN")`. The page and the preview page each call
    `requireVendorRole("ADMIN")`. A signed-out request redirects to `/login`. A signed-in non-admin
    staff member sees `PanelRefusal`. Both pages use `PageContainer width="wide"`.
    `tests/staff-nav-parity.test.ts`, `tests/operator-doc-coverage.test.ts` and
    `tests/page-container.test.ts` pass.
R13. The gallery shows one card per registered theme, with its label, description and highlights.
    The active theme's card shows an "Active" badge and no Apply button. Every other card shows
    Preview and Apply.
R14. `applyStorefrontThemeLayout` and `updateThemeSettings` in `features/admin/themes.ts` return a
    refusal without writing anything when `requireVendorRole("ADMIN")` fails, and refuse an unknown
    theme key or enum value without writing anything. On success, `applyStorefrontThemeLayout`
    writes exactly `{ activeThemeKey }`, and `updateThemeSettings` writes only keys from the six
    theme fields. `tests/theme-actions.test.ts` asserts each of these against a mocked
    `updateVendorStorefrontConfig`. Neither function calls any other repository or service write.
R15. Each manifest has `settings`, the list of settings its components read: `classic-grocery` =
    `["fontPreset"]`; `modern-grocery` = `["fontPreset", "heroStyle", "showPromoStrip",
    "showDietaryBadges", "showTrustStrip"]`; `restaurant` = `["fontPreset", "showPromoStrip",
    "showDietaryBadges", "showTrustStrip"]`. A registry test asserts these lists. The settings form
    renders an input only for the active theme's settings. `updateThemeSettings` leaves settings
    outside that list unchanged rather than resetting them.
R16. `/staff/themes/preview/<key>` for each registered key renders that theme's `HomePage`
    component with the store's real data, inside a wrapper carrying `brandStyle(profile.primitives)`,
    `data-theme` and `data-font`. An unregistered key returns 404. The page contains no `<iframe>`
    and no desktop/mobile toggle. Its toolbar shows Back, and Apply unless the theme is active. It
    says that the header and footer are not shown, and that opening the same link on a phone shows
    the phone layout.

**Copy, vendors, mobile, safety**

R17. Every highlight and description in `lib/themes/registry.ts` names only something the theme's
    components render, checked line by line against the plan's scope list. None mentions product
    cards, a mobile bar, item cards, item options or prep time.
R18. No file under `components/themes/` or `components/staff/Theme*` contains a vendor name. Every
    shopper-facing claim in them (a trade, dietary, quality or delivery claim) is either the
    vendor's own copy field or hidden when its vendor flag or field is unset; none falls back to
    platform-written filler (`#239`). `tests/vendor-neutral-copy.test.ts` passes.
R19. With `modern-grocery`, and then `restaurant`, active for SriMart, `/` under preview renders
    without an error state, and its wrapper's inline style carries SriMart's brand colour values,
    not Aheed's.
R20. With each of the three themes active for Aheed, `scripts/verify-mobile-layout.ts --widths 360`
    on `/` reports no horizontal overflow, and every link in the R9 bars measures at least 44px high.
R21. With `restaurant` active for Aheed under preview, a product added from `/categories` appears in
    `/cart`, and `/checkout` loads.
R22. `npm run build` passes, including `postbuild` (`scripts/check-client-syntax.ts`, Safari / iOS
    15.4).

**Docs and tracking**

R23. `docs/store-admin-guide/admin-tabs-guide.md` has a `/staff/themes` section describing only
    controls that exist, including that the preview shows the homepage only.
    `specs/architecture.md` has a "Storefront themes" subsection stating the rule: themes are code,
    the choice is data, and themes never write. `specs/design-system.md`'s typography section
    names the five presets and says Poppins is the default. `npm run kms:validate` and
    `npm run kms:check-generated` pass (after `kms:build-index` is run on the last doc edit), and so do
    `npm run kms:assemble:internal` and a Next build in `kms/site-internal`.
R24. Follow-on issues exist, each on board project #3 and linked from a `#1925` comment: one for
    theme-specific product cards, category pages and product pages, and one each for restaurant item
    options, ASAP ordering with prep time, and a pause-ordering switch.
R25. `CHANGELOG.md` has an entry under `## [Unreleased]` that names `#1925` (Gate 4).
R26. `npm run lint`, `npm run typecheck`, `npm run format:check` and
    `npx vitest run --maxWorkers=4` (the full suite, run alone) all pass.
