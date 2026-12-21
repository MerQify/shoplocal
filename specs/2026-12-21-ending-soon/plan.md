---
id: ending-soon
title: "Ending Soon: deals in their last 14 days, with urgency badges, in the panel and on /categories (plan)"
audience: [dev]
type: spec
status: approved
version: "1.0.0"
updated: 2026-12-21
visibility: internal
summary: "#1896: the Flash Deals panel becomes Ending Soon. Every deal that truly ends shows in its last 14 days, soonest first, with a Last Chance / Flash Deal / Hurry / Within a Week / Don't Miss Out badge, in the right-edge panel and in a new section on /categories."
tags: [promotions, storefront, consumer-law, design-system, migration]
related: [promotions-corner-widget, discount-code-no-stacking, discount-followups]
---

# Ending Soon (plan)

## Why

The owner asked on 21 Dec 2026 for "Flash Deals" to become **"Ending Soon"**, with these changes:
- it shows every offer ending within 14 days, soonest first;
- each offer carries a striking urgency badge;
- it also appears as a section on `/categories`, after the WhatsApp banner.

`#1872`, still on staging, limits the panel to deals of at most 72 hours, plus longer deals in their
final 72 hours. That rarely shows anything. The owner wants a fuller, more urgent panel.

## Owner decisions this spec encodes (21 Dec 2026, `#1896`)

- **Ship it in the pending production release**, with `#1871`, `#1872` (+`#1876`), `#1889`, `#1893`,
  `#1891` and `#1894`. Production never shows "Flash Deals".
- **Both surfaces.**
  - The right-edge tab and panel are renamed "Ending Soon".
  - A new "Ending Soon" section on `/categories` goes directly after the WhatsApp banner.
- **Only deals that truly end.** A deal qualifies only if all of these hold:
  - it has a discount code;
  - it has a start and an end date;
  - its code starts no later and ends no later than the deal.

  This is `#1872`'s safeguard, unchanged. Was-prices and multi-buys have no end date, so they
  never appear.
- **Badges** use icons from the registry (colourful Noto artwork) on bold colours, not typed emoji.
- **Wording**, owner-approved on the proposal's recommendation:

  | Days left | Badge |
  | --- | --- |
  | 1 | "Last Chance!" |
  | 2–3, deal no longer than 72 hours | "Flash Deal!" |
  | 2–3, longer deal | "Hurry, Ends Soon!" |
  | 4–7 | "Ends Within a Week!" |
  | 8–14 | "Don't Miss Out!" |

  The CMA reads "flash" as a short sale, and "this week" would be false for a Friday deal ending
  the next Thursday.
- **Order:** soonest end first. This replaces `#1872`'s audience/basket/priority ranking. Audience
  eligibility still hides a deal the visitor can't use.
- **A per-store limit on how many deals show** (owner, 21 Dec 2026, on the spec review):
  - store staff set "most Ending Soon deals shown" on the Storefront settings page;
  - it applies to both the panel and the `/categories` row;
  - the default is 10, and the range is 1–20;
  - one additive `VendorConfig` column holds it, through a migration in this release.

  The candidate read changes to "deals ending in the next 14 days, soonest first". The old read took
  the 50 highest-priority promotions, so a low-priority deal ending soon could be missed; it no
  longer can.
- **A "More Deals" card and an "All deals" section** (owner, 21 Dec 2026, with the spec approval;
  no separate `/deals` page, by the owner's correction):
  - The home carousel ends with a "More Deals" card that links to `/categories#all-deals`.
  - On `/categories`, after the WhatsApp banner, come the Ending Soon row and then "All deals".
  - "All deals" lists every other live deal this visitor can use, with no store limit: first the
    Ending Soon deals beyond the limit, with their badges, then the carousel's deals.
  - So a deal beyond the carousel's 12, or beyond the Ending Soon limit, is always reachable.
- **The staff guide documents the numbers:**
  - the carousel's maximum;
  - how "More Deals" works and where it goes;
  - how many Ending Soon deals (Flash Deals included) show at a time.

## Scope

- **`lib/promotion-placement.ts`.**
  - One window replaces "flash" and "ending-soon": a qualifying deal is in Ending Soon while it has
    14 days or less left.
  - Days left are whole days, rounded up.
  - A pure `urgencyTier` picks the badge.
  - The staff placement line is reworded.
- **`rankWidgetPromotions`.** Soonest end first, cut to the store's limit.
- **More Deals and All deals.**
  - A last carousel slide.
  - An "All deals" section on `/categories`, fed by the same per-visitor read as the Ending Soon
    row (`getAllDealsForVisitor`).
- **The store setting.**
  - A `VendorConfig.endingSoonMaxDeals` column (default 10), set by a hand-authored migration.
  - A field on `/staff/storefront`, validated to 1–20.
  - A repository read of deals ending in the next 14 days, soonest first.
- **Widget payload.** `kind` becomes `urgency` and `urgencyLabel`. It still never contains a code.
- **Icons and colours.**
  - Two new registry icons: `flame` and `lightning`. The existing `clock` and `timer` are reused.
  - Four urgency colour tokens, each pair at least 4.5:1 contrast.
  - A shared `UrgencyBadge` component.
- **Panel.** Renamed, and each deal shows its badge.
- **`/categories`.** A server-rendered "Ending Soon" row between the WhatsApp banner and Value
  Bundles. It uses the same per-visitor read and order as the panel.
- **Docs.**
  - The staff guide: panel section, placement table, consumer-law section and sanity checks.
  - The shopper guide, the privacy page's cookie wording, `specs/design-system.md` and the
    CHANGELOG.

## Decisions taken in this spec (for approval)

- **No automatic opening on `/categories`.** The panel no longer opens by itself on `/categories`
  itself, because the section shows the same deals there. Department pages (`/categories/…`), home
  and search are unchanged, and the tab still shows on `/categories`.
- **The cookie name stays `store_promo_widget`.** Its purpose is unchanged, so the pending cookie
  sign-off is unaffected. Only its description is reworded.
- **The staff placement reasons keep their wording**, minus "runs longer than 72 hours", which no
  longer applies.

## Deliberately excluded

- **`#1890`'s referral boost and its deal-length setting.** Its spec must restate them against this
  window.
- **A countdown timer.** The panel states the exact end ("Ends Sun 22 Dec, 11:59 pm") alongside the
  badge. A ticking clock adds pressure without adding truth.
- **Pushing deals trimmed by the limit back into the carousel.** That would need the shared
  carousel cache to know each visitor's audience. Instead, "All deals" on `/categories` lists them.
- **A configurable carousel size.** It stays at the existing 12 (`HERO_PROMOTION_LIMIT`), and the
  staff guide documents it.
- **Email, the checkout and the home carousel's own design.** The carousel only loses the deals that
  move to Ending Soon, as it does today.

## Risks

- **Consumer law.** "Last Chance!" is only true if the deal really ends. The staff guide must say
  plainly: never extend, re-run or re-date a deal after it has shown an urgency badge.
- **Panel size.** It now holds every qualifying deal. The existing previous/next navigation and swipe
  handle a long list, but check phone height on staging.
- **Release.** This changes `#1872` before it reaches production, so `#1872`'s staging checks must be
  re-run on the new build.
- **Migration.**
  - The release now carries one migration: an additive column with a default, so nothing is
    dropped and reverting the code leaves only an unused column.
  - It must reach every cell database: the ShopLocal staging and production databases, and the AFC
    cell's.
  - Its staging merge is asked for, not done automatically.
