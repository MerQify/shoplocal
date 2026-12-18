---
id: promotion-picture-enlarge
title: "Enlarge a promotion's picture; the storefront shows website promotions only (plan)"
audience: [dev]
type: spec
status: approved
version: "1.0.0"
updated: 2026-12-18
visibility: internal
summary: "Slice A of the promotions UX work (#1871): shoppers can open a promotion's whole picture from the landing-page carousel, and the storefront stops showing promotions saved for WhatsApp, Facebook or Instagram."
tags: [promotions, storefront, accessibility, ux]
---

# Enlarge a promotion's picture; website promotions only (plan)

**Goal:** A shopper can see the whole of a promotion's picture, not just the strip left visible
behind the carousel copy. The storefront shows only the promotions staff saved for the website.
This is slice A of the owner-approved proposal (2026-12-18). Slice B, the corner promotions widget,
is `#1872` and builds on this slice's channel filter.

## Why

- **The picture is mostly hidden.** In `components/layout/PromotionHero.tsx` each slide's picture
  is an `absolute inset-0 … object-cover` background under a `from-black/80` gradient. The
  headline, subtitle and call to action sit on top of it, inside a container up to `max-w-lg`
  (512px) wide, which is wider than the panel itself at `lg` (about 345px on a 1568px viewport,
  measured on AFC staging 2026-12-18). Almost all of the picture sits behind text, and
  `object-cover` crops the rest. The owner's screenshot of the "Fresh Meat Sale" slide shows a
  picture whose own lettering is unreadable.
- **Other channels leak onto the website.** `listLivePromotions` (`lib/repositories/promotions.ts`)
  filters by vendor, `isActive` and dates, but not by `channel`. The staff form labels WhatsApp,
  Facebook and Instagram as "(Preview)", yet a promotion saved for one of them still renders in the
  website hero.

## Scope (this slice)

1. **Channel filter, storefront only.** `listLivePromotions` gains an optional `channel` argument.
   With it, the `where` clause adds `channel`; without it, the query is unchanged.
   `getLivePromotionsForStorefront` (`lib/promotions-service.ts`) passes `"WEBSITE"`.
   **`resolveAutoPromotionAtCheckout` (`lib/promotions-checkout.ts`) deliberately keeps calling
   it without a channel.** A discount code promoted on WhatsApp is still a real code, and checkout
   auto-apply must not change in a slice about display. The landing cache
   (`lib/landing-promotion-cache.ts`) holds rows for at most 30 s, so it needs no version bump;
   rows cached before deploy age out by themselves.
2. **Enlarge control on each slide that has a picture.** It sits at the slide's top-right, above
   the gradient, as an `<a>` whose `href` is the picture's public URL. This is progressive
   enhancement: with no JavaScript it opens the picture itself; with JavaScript it opens the
   dialog below instead. Its accessible name is `Enlarge picture: <headline>`. Like the CTA, it is
   removed from the tab order when its slide is not the current one. A slide without a picture
   renders no control.
3. **The dialog.** A native `<dialog>` opened with `showModal()`. Precedent:
   `components/layout/LocationControl.tsx`; `<dialog>` is supported from Safari 15.4, the
   project's browser floor. It shows the **whole** picture (`object-contain`, never cropped,
   at most the viewport's height minus room for the text), the promotion's headline as its
   heading, the subtitle, and the same CTA (same `promotionHref` / `promotionLabel` as the slide).
   It follows `specs/design-system.md` "Modal surfaces": `aria-modal="true"`, `aria-labelledby`
   pointing at its heading, focus moves into it on open, Esc closes it, and focus returns to the
   enlarge control on close. A click on the backdrop and a labelled close button
   ("Close picture") also close it.
4. **Carousel pauses while the dialog is open.** Rotation stops on open. On close it resumes only
   if it was rotating before, so a shopper who pressed Pause stays paused.
5. **Icon.** A new functional registry key `expand` (Lucide `maximize-2`), used through
   `<Icon name="expand" />` per ADR-008, then `npm run icons:build`.
6. **Docs.** Shopper guide (`docs/shopper-help/shopping-guide.md`, "Homepage" bullet): how to see
   a promotion's whole picture. Staff guide (`docs/staff-playbook/staff-tabs-guide.md`,
   Promotions section): only **Website Storefront** promotions appear on the storefront; the other
   channels are previews and appear nowhere on the site.

## Deliberately excluded

- **The corner promotions widget and the carousel/widget split.** That is slice B, `#1872`.
- **Audience segments.** `audienceSegment` is stored but unused, and stays unused.
- **Pinch-zoom or pan inside the dialog.** The browser's own pinch-zoom works on the page. A
  custom zoom gesture is not needed to see the whole picture.
- **Changing the slide layout** (the text over the picture) or the existing dots' `transition-all`
  (a pre-existing design-system breach, out of scope; not made worse here).
- **Checkout auto-apply's channel behaviour.** Unchanged on purpose (see Scope 1). If the owner
  wants WhatsApp-only codes excluded from auto-apply, that is its own proposal.

## Open items carried forward

- Slice B (`#1872`): owner approved auto-open = desktop only, once per browser, after about 8 s or
  the first scroll.
