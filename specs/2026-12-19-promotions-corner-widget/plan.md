---
id: promotions-corner-widget
title: "Promotions corner widget with audience-aware eligibility (plan)"
audience: [dev]
type: spec
status: approved
version: "1.1.0"
updated: 2026-12-20
visibility: internal
summary: "Slice B of the promotions UX work (#1872, resolves #1876): store-wide and discount-code promotions move from the landing carousel into an auto-expanding corner widget, and one fail-closed customer-type rule governs the carousel, the widget and checkout auto-apply."
tags: [promotions, storefront, checkout, accessibility, privacy, ux]
related: [promotion-picture-enlarge]
---

# Promotions corner widget with audience-aware eligibility (plan)

**Goal:** Campaigns and discount codes stop competing with product and bundle deals in one
carousel. They get their own expandable corner widget, which opens once per browser session on
every device. The customer-type setting staff already choose (`audienceSegment`) finally has an
effect, and it means the same thing in the carousel, the widget and checkout auto-apply. A visitor
whose type is not known is never treated as a new customer.

Issue `#1872`. Resolves `#1876`. Slice A (`#1871`, channel filter and picture enlargement) is on
`staging` and is the base of this branch.

## Owner decisions this spec encodes (18 and 19 Dec 2026)

The full record is the body of `#1872`. In short:

1. **Split.** Store-wide campaigns and discount-code promotions go to the widget. Product, bundle
   and department promotions stay in the carousel. Nothing appears in both.
2. **Pages.** The widget appears on home, departments, search, product and bundle pages only.
3. **Automatic expansion.** (Narrowed 20 Dec: home, department and search pages only; see below.)
   The top-ranked promotion expands by itself on the first widget page
   seen in each new browser session, for guests and signed-in customers, on every device.
4. **Session.** One first-party session cookie, shared by all tabs, deleted when the browser closes.
5. **Material edit.** A hidden promotion comes back within the session only if its heading,
   description, image, offer, badge, button text or link changes.
6. **Layouts.** Desktop corner panel, tablet portrait and tablet landscape panels, mobile bottom
   sheet.
7. **Navigation.** Horizontal swipe, plus buttons.
8. **Ranking.** Eligibility, then audience relevance, then basket relevance, then staff priority.
9. **#1876.** Customer type filters the carousel, the widget and checkout auto-apply alike.
   Checkout auto-apply also requires the website channel. A typed code is unaffected.

Validation amendments (owner, 20 Dec):

- **Product and bundle pages never open the panel by themselves.** The tab shows there. The
  once-per-session opening waits for the next home, department or search page, so the panel never
  covers a page's add-to-basket control unasked.
- **The widget sits at `z-30`, not `z-40`.** The cart drawer and the floating basket button live in
  the sticky header's `z-40` stacking context, so a `z-40` widget painted over the open drawer and,
  on phones, over the basket button.

Approval clarifications (19 Dec):

- **(a) Unknown fails closed.** Guests, and any case where status cannot be read, are *unknown*.
  An unknown visitor qualifies only for "all customers" promotions.
- **(b) Checkout regression.** Auto-apply changes get unit and staging regression testing. Manual
  codes stay exactly as they are.
- **(c) UK cookie rules.** The cookie's basis is set out below.

## Why the design looks like this

- **Where promotions go is a pure function of the target columns.** `Promotion` has `productId`,
  `bundleId`, `categoryId` and `discountCodeId`.
  - The widget takes a promotion with no product and no bundle, provided it is either store-wide
    (no category) or carries a discount code.
  - A department promotion *with* a code is a discount offer, so it goes to the widget.
  - A department promotion *without* a code is a department offer, so it stays in the carousel.
  - No schema change.
- **Customer type is computed, never stored.**
  - *New* and *returning* depend on whether the signed-in customer has an order at this store
    outside `PENDING_PAYMENT` and `CANCELLED`. Those two statuses never mean a real purchase.
  - *Loyalty member* means a `LoyaltyAccount` row for this store and user, with
    `VendorConfig.loyaltyEnabled` on.
  - A guest costs no query: no user id means unknown.
  - Any thrown error also gives unknown. That is clarification (a): the rule fails closed.
- **The widget fetches after render.** It calls `GET /api/promotions/widget`, which follows the
  precedent of `app/api/rewards/route.ts`.
  - The landing page's shared promotion cache (`lib/landing-promotion-cache.ts`, staging only)
    stays shared, because nothing per-visitor goes into it.
  - The widget never delays the first paint.
- **The carousel filters after reading.** The landing page already reads the session for the
  rewards launcher (`getStorefrontSession`, memoised per request). The carousel's eligibility
  filter runs in memory on the rows `getLivePromotionsForStorefront` returns.
  - A guest therefore adds no query.
  - A signed-in visitor adds the status query (two reads).
  - Trade-off: the carousel query still takes the top 12 live website promotions before widget
    rows are removed, so the carousel can show fewer than 12. Accepted: production has had at
    most 8.
- **Visibility uses `usePathname()` inside the client widget**, as `components/cart/CartDrawerShell.tsx`
  already does, plus a pure route rule.
  - `#1872`'s proposal said "a layout prop". The `(storefront)` layout serves shop pages *and*
    cart, checkout, account and login, so a layout prop cannot tell them apart.
  - CLAUDE.md bans only `proxy.ts`/`middleware.ts`, not client pathname reads. The behaviour is
    unchanged; only the mechanism differs from the proposal.
- **The panel is non-modal.** It is a corner panel or a partial bottom sheet, and the page behind
  stays usable.
  - `specs/design-system.md` "Modal surfaces" says a non-blocking surface must **not** trap focus.
  - Opening the panel automatically must not move focus either: an unrequested focus jump is a
    WCAG 3.2.1 failure.
  - When the visitor opens it from the tab, focus moves in. Esc closes it and focus returns to
    the tab.
  - This refines `#1872`'s "dialog semantics, focus management" line.
- **No text sits over a picture.** The picture has its own area (`object-contain`) beside or above
  the text. This removes `#657`'s contrast problem for the widget by construction, with no scrim.
  It also makes `#1872`'s "image enlargeable" unnecessary, because the whole picture is shown.
- **The cookie banner comes first.** On a first visit the cookie banner is almost always showing
  at the bottom. The automatic expansion waits until the banner has gone, either because a consent
  cookie already exists or because `CONSENT_CHANGE_EVENT` fires on this page. The two never
  compete, and the consent choice is never obscured.
- **Layering.** Widget `z-30`, below the sticky header's `z-40` layer, which holds the cart drawer
  and the floating basket button. Above it too: the cookie banner (`z-50`), `FloatingContact`
  (`z-50`) and `CartFeedback` (`z-[60]`). While the
  widget is expanded, `FloatingContact` is hidden. On mobile, the bottom-left `RewardsLauncher` is
  hidden as well, because the sheet spans the full width.

## UK cookie rules (clarification c)

- **The cookie.** It is `store_promo_widget`: first-party, with no `Max-Age` or `Expires`, so the
  browser deletes it when the session ends. Attributes are `SameSite=Lax; Secure; path=/`. It
  holds only:
  - a flag that the widget has expanded automatically this session;
  - up to 20 ids of promotions the visitor hid, each with an 8-character fingerprint of its
    customer-facing fields.

  It holds no identifier and no personal data. It is written and read only in the browser. No
  server code reads it, and it is never used to choose or rank promotions beyond leaving out the
  ones the visitor hid.
- **Basis.** PECR regulation 6, the strictly necessary exception, as the ICO's guidance on storage
  and access technologies (updated 29 Apr 2026) applies it:
  - It counts "recording information or selections the user makes on an online service" as
    strictly necessary.
  - It states that "session cookies used to store a user's preference can rely on the strictly
    necessary exception, provided they are not linked to a persistent identifier", provided the
    information is used solely for that purpose.
  - Source: [ICO, what are the exceptions](https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guidance-on-the-use-of-storage-and-access-technologies/what-are-the-exceptions/).
- **Transparency.** The cookie is named and described in the privacy notice's "Cookies and Local
  Storage" list. That list renders from `lib/storage-keys.ts` and is guarded by
  `tests/privacy-cookies-section.test.tsx`.
- **Residual point, carried to the owner.** The same guidance says no exception covers "any
  advertising-related purpose, including … frequency capping". It does not say whether a shop's
  own on-site offers count as online advertising. This design stays inside the exception's stated
  conditions. That is a reasoned reading, not legal advice, and owner or legal sign-off is
  recommended before production.
- **Fallback, if sign-off is withheld.** Store nothing and keep the state in memory. A full reload
  or a new tab would then expand the widget again. Switching to it is a change to one module
  (`lib/promotion-widget-session.ts`).

## Scope (this slice)

1. **Pure logic modules, all unit tested:**
   - `lib/promotion-placement.ts`: carousel or widget.
   - `lib/promotion-eligibility.ts`: customer status type, eligibility, widget ranking.
   - `lib/promotion-fingerprint.ts`: material-edit fingerprint.
   - `lib/promotion-widget-routes.ts`: which paths show the widget.
   - `lib/promotion-widget-session.ts`: cookie parse and serialise.
   - `lib/swipe.ts`: horizontal swipe classifier.
2. **Customer status.**
   - Repository `lib/repositories/customer-status.ts`: pure, with client, `vendorId` and `userId`
     injected.
   - Facade `lib/customer-status-service.ts`: resolves the session and fails closed.
3. **Carousel.** `app/(landing)/page.tsx` passes `PromotionHero` only promotions placed in the
   carousel *and* eligible for the visitor.
4. **Endpoint.** `app/api/promotions/widget/route.ts` returns at most 4 ranked widget promotions
   for this visitor.
5. **Widget.** `components/promotions/PromotionWidget.tsx` (client), mounted once in
   `components/layout/StorefrontChrome.tsx`, so it covers both the landing and storefront layouts.
   It provides the folded-corner tab, the four layouts, buttons and swipe, the position indicator,
   close, "Hide this offer", automatic expansion and coexistence with the floating controls.
6. **Checkout.**
   - `resolveAutoPromotionAtCheckout` (`lib/promotions-checkout.ts`) takes the customer status,
     queries `WEBSITE` only, and skips ineligible promotions.
   - `app/(storefront)/checkout/page.tsx` resolves the status from the session it already reads.
   - The manual-code path is not touched.
7. **Privacy notice.** The cookie key is added to `lib/storage-keys.ts` and listed on
   `/privacy#cookies`.
8. **Docs.**
   - Staff guide: the Promotions section covers where promotions appear, what customer type does
     (including unknown), and the website-only rule for checkout auto-apply.
   - Shopper guide: the offers widget.
   - `specs/design-system.md`: the bottom floating surfaces and their layer order, a standing
     decision.

## Deliberately excluded

- **Analytics, impressions, A/B tests, server-side dismissal history.** Out of scope by owner
  decision. Any of them would also change the cookie analysis above.
- **Picture enlargement inside the widget.** The whole picture is shown, so enlarging is not
  needed.
- **Changing the carousel's appearance or its dots' `transition-all`.** That is `#1877`.
- **A carousel contrast scrim.** `#657` stays open for the carousel. The widget avoids the problem
  by layout.
- **Auto-applied promotions with no code (`#147`) and merging promotions with bundles (`#404`).**
- **Pages outside the agreed list.** `/whatsapp-offers`, `/quick-shop`, `/shop-your-list`, help,
  legal and contact pages do not show the widget. The owner named home, departments, search,
  products and bundles.
- **Raising the carousel query limit** to make up for widget rows (see the trade-off above).
- **Remembering the shown promotion across a full page load.** The position is kept in memory for
  the life of the page. Putting it in the cookie would widen what the cookie holds.
- **Checking a guest's email against past orders at checkout** to promote them from unknown.
  Clarification (a) asks for unknown to fail closed. Matching on a typed email is identity
  inference, which the owner did not ask for.

## Deployment order

`#1871` is promoted to production first, then `#1880`, then this slice. Every production step
needs the owner's separate approval. The PR into `staging` closes `#1872` and `#1876` only when
it ships (`Closes #1872`, `Closes #1876` on separate lines, per `#112`).

## Open items carried forward

- **Cookie classification sign-off** (residual point above): owner or legal, before production.
- **Staging test data.** Validation creates segment-specific promotions on the ShopLocal staging
  stores and leaves them inactive afterwards (`validation.md`).
