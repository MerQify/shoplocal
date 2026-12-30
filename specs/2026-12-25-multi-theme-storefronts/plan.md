---
id: 2026-12-25-multi-theme-storefronts-plan
title: "Multi-theme storefronts — registry, /staff/themes, modern-grocery and restaurant (plan)"
audience: [dev]
type: spec
status: draft
version: "1.0.0"
updated: 2026-12-25
visibility: internal
summary: Lets a store switch between three storefront themes (classic-grocery, modern-grocery, restaurant) from /staff/themes, with a real preview, font presets and per-theme homepage settings, without touching catalogue or checkout (#1925).
tags: [themes, storefront, design-system, staff-panel]
---

# Multi-theme storefronts (plan)

Issue: `#1925`. `requirements.md` holds the checkable criteria; this file explains why they say what
they say.

**Goal:** turn colour-only branding into a choice of storefront themes. Each theme is a different
header and homepage design. A store can preview a theme with its own data, apply it in one click and
switch back at any time. Products, categories, prices, promotions, delivery rules, accounts, basket,
checkout and payments do not change when the theme changes.

## How this slice started

Another session built four "phases" of this work on 23 Dec 2026, before any issue existed. It
wrote a Phase-1-only spec and left everything uncommitted on a branch cut from a stale `main`
(`#1810`, 49 commits behind `staging`). That code is preserved in commit `a67a131f` on
`feature/multi-theme-foundation`. This slice is the sanctioned version of it: it rebuilds on
`feature/1925-multi-theme`, cut from `origin/staging`, and takes that code as its **starting point**
rather than its definition of done. The old `specs/2026-12-23-multi-theme-foundation/` folder is
not carried across; this folder replaces it.

Reading that code against its own claims found six gaps. The requirements exist to close them:

| Gap found in `a67a131f` | What this slice does |
|---|---|
| `cardStyle`, `headerStyle` and `showFeaturedRail` are saved and shown as settings, but no component reads them, so a merchant changes them and nothing happens | Remove them: the columns, their enums, the form controls and the guide text (R4). The migration has never been applied anywhere, so it can still be reshaped |
| The settings form shows every control whatever the theme, but `heroStyle` affects only `modern-grocery` and the section toggles affect neither the classic theme nor its homepage | Each theme declares the settings it reads, and the form shows only those (R15) |
| The "preview" page is a hand-drawn mock built from the store name and category names, not the theme. Its "Mobile" toggle narrows a box, but the theme's layout reacts to the *screen* width, so the box still shows the desktop layout | The preview renders the theme's real homepage component with the store's real data. The fake mobile toggle is removed, and the page tells the admin to open the same link on a phone (R16) |
| Restaurant claims `supportsModifiers: true`, but item options do not exist | Every theme says `false` until item options ship (R2) |
| Gallery copy promises "streamlined quick-add product cards", "a mobile bar" and "landscape item cards", none of which exist. Product cards, category pages and product pages are the same in every theme | The copy is rewritten to name only what each theme renders (R17). Theme-specific cards, category pages and product pages become a follow-on (below) |
| All five font families are preloaded on every page for every store, although a store uses one | Only Poppins, the default, is preloaded (R10) |

The code also never used a `HomePage` slot: the landing page hardcoded `activeThemeKey === …`
branches. This slice moves the classic homepage body into
`components/themes/classic-grocery/ClassicHomePage.tsx` and makes the landing page pick the homepage
through the resolver, so adding a theme means one folder plus one registry entry (R8).

## Scope

- **Registry** (`lib/themes/registry.ts`, `lib/themes/types.ts`): three themes, all `AVAILABLE`
  (owner decision on `#1925`, 25 Dec 2026). Each has a label, description, highlights, capabilities,
  default font and the list of settings it reads. The resolver falls back to `classic-grocery` for
  any unknown key.
- **Resolver** (`components/themes/resolve.ts`): returns `HomePage`, `Header` and `Footer` for the
  stored key. These are the only three slots any theme changes today. The resolver does not carry
  four aliases that every theme maps to the same component.
- **Themes**:
  - `classic-grocery` is today's storefront, unchanged.
  - `modern-grocery` (inspired by skvp.co.uk) has the canonical header plus a bar of category
    links, and a homepage with a hero in three shapes (`heroStyle`: split beside the live-promotion
    carousel, full width, or compact), vendor-gated dietary badges, a deals
    strip built from live promotions, a shop-by-category grid, a trust strip and feedback cards.
  - `restaurant` has the canonical header plus a bar of menu-section links, and a homepage with a
    compact ordering hero, dietary badges, a meal-deal strip, large category ("menu section") cards,
    a service strip and feedback.
- **Schema**: one migration that only adds things to `VendorConfig`: `activeThemeKey`,
  `fontPreset`, `heroStyle` and three section toggles, all `NOT NULL` with defaults. Every existing
  row becomes `classic-grocery` + `POPPINS`, so nothing changes until a store chooses.
- **Fonts**: Poppins, Plus Jakarta Sans, Inter, DM Sans and Playfair Display (display font paired
  with DM Sans) are bundled with `next/font/google` and switched by `data-font` on the storefront
  wrapper only. The staff panel keeps Poppins.
- **`/staff/themes`** (Store Admin): a gallery with an industry filter and an Active badge, one-click
  Apply, a settings form limited to the active theme's settings, and the real preview at
  `/staff/themes/preview/[themeKey]`. There is no iframe, so CSP `frame-ancestors 'none'` stays.
- **Docs**: the admin guide section, a "Storefront themes" subsection in `specs/architecture.md`
  (the standing decision: themes are code, choice is data), and a typography update in
  `specs/design-system.md`.

## Deliberately excluded

- **Theme-specific product cards, category pages, search results and product pages.** Every theme
  shares today's components. This slice keeps the value inside a reviewable size; a follow-on issue
  is filed (R24).
- **Restaurant commerce**: item options (modifiers), ASAP ordering with prep time, a "pause
  ordering" switch, a kitchen order flow, a combo builder, and tips, service charge or table
  ordering. The restaurant theme is a layout running on today's commerce. The gap list is on
  `#1925`'s first comment. Item options, ASAP ordering and the pause switch get follow-on issues
  (R24) because they are the minimum for a takeaway to trade.
- **Per-theme colour defaults**: applying a theme keeps the store's colours.
- **A per-theme logo, images or copy beyond today's `/staff/storefront` fields.**
- **A true phone-width preview** (an iframe on a route allowed by `frame-ancestors 'self'`). This
  can be added later if opening the preview link on a phone proves too clumsy.
- **Theme analytics** (which theme converts better).

## Rationale for the shape

- **Themes are code, the choice is data.** A theme is a folder of React components plus a typed
  manifest. The database stores only which theme and which settings, as enum and boolean columns,
  following ADR-004 and the no-`Json` rule. That keeps every theme type-checked against the same data
  contracts, and keeps the basket, checkout and account flows theme-agnostic by construction: themes
  read data and call the existing services, and never write anything.
- **Removing the dead settings beats wiring them.** Card and header style variants would need
  design work on every card in the app. Shipping controls that do nothing is the "documented
  capability that does not exist" failure that `CLAUDE.md` warns about.

## Corrections made at Build

- **The category and menu bars scroll with the page; they are not sticky.** The header already
  pins its logo row and phone search row at `top-0` (`#960` deliberately cut that pinned height on
  phones), so a second `top-0` sticky bar slid under it and was never seen once the page scrolled.
- **`heroStyle` now has three distinct shapes.** In `a67a131f`, `SPLIT_PROMO` and `FULL_BLEED`
  rendered identically, which is R4's dead-setting problem inside one setting. `SPLIT_PROMO` now
  puts the live-promotion carousel (`PromotionHero`) beside the headline, as the classic hero does,
  and hides the deals strip so the same promotions are not shown twice.

## Open items carried forward

- The follow-on issues for theme-specific product surfaces, restaurant item options, ASAP ordering
  and pause ordering (R24).
- `prisma migrate deploy` on dev needs the owner (auto mode refuses it); see validation R5.
