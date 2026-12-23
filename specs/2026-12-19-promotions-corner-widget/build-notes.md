# Promotions corner widget with audience-aware eligibility (build notes)

Build commit `b47b1f6a` on `feature/1872-promotions-corner-widget`, built in the worktree
`E:\GitRepositories\shoplocal-wt-1872` (its own `node_modules` from `npm ci`; `.env`/`.dev.vars`
copied from the main checkout, both pointing at the **dev** database `ep-withered-wildflower`).
Spec commit `64eb2648`. Base `origin/staging` at `b9ae0e81` (includes `#1871`). No migration.

## What changed and why

**Pure modules (all unit tested, no Prisma, no request context):**

- `lib/promotion-placement.ts`: R1, the carousel or widget rule.
- `lib/promotion-eligibility.ts`:
  - `CustomerStatus`, `UNKNOWN_CUSTOMER`, `isPromotionEligible` (R2);
  - `rankWidgetPromotions` (R5);
  - `selectCarouselPromotions` (R7).
- `lib/promotion-fingerprint.ts`: R6, FNV-1a 32-bit over a JSON array of the material fields.
- `lib/promotion-widget-routes.ts`: R10.
- `lib/swipe.ts`: R17.
- `lib/promotion-widget-session.ts`: R12/R13.
  - Value format: `1.<0|1>[.<id>~<8hex>]…`.
  - `hidePromotion` replaces an existing entry for the same id rather than adding a second.
  - Browser `readWidgetSession`/`writeWidgetSession` live here too.
- `lib/promotion-widget.ts`: the `WidgetPromotion` type, `addMoreLabel` (R9) and `toWidgetPromotion`. Kept out of `route.ts`, because a Next route file may export only handlers and config.

**Customer status (R3/R4):**

- `lib/repositories/customer-status.ts`: three reads in parallel.
  - `order.findFirst` with status `notIn [PENDING_PAYMENT, CANCELLED]`;
  - `loyaltyAccount.findUnique` on `vendorId_userId`;
  - `vendorConfig.findUnique` for `loyaltyEnabled`.
- `lib/customer-status-service.ts`: a null user returns unknown with no query; a throw returns unknown and calls `console.error`.

**Endpoint (R8):**

- `app/api/promotions/widget/route.ts`. Reads the session the same way `app/api/rewards/route.ts` does, and wraps everything in try/catch, so any error returns `{promotions: []}` with the same no-store header.
- `lib/promotion-widget-service.ts` `getWidgetPromotionsForVisitor`. Uses tenant, `listLivePromotions(…, 50, "WEBSITE")`, the status, and the cart via `getCartIdentity()` and `getCartRepository().getSummary()`.
- New repository function `listBasketCategoryIds` in `lib/repositories/promotions.ts`: each product's category plus its parent.

**Carousel (R7):**

- `app/(landing)/page.tsx` adds a fourth entry to the existing `Promise.all`: profile plus `getStorefrontSession()` (memoised, so no second session read), then `resolveCustomerStatus`, or `UNKNOWN_CUSTOMER` with no profile.
- It then filters with `selectCarouselPromotions`.
- `lib/promotions-service.ts` and `lib/landing-promotion-cache.ts` are untouched.

**Checkout (R21):**

- `resolveAutoPromotionAtCheckout` takes `status` as the 4th parameter (`now` is now the 5th). It passes `"WEBSITE"` and filters with `isPromotionEligible`.
- `getAutoPromotionForCheckout` takes the status as well.
- `app/(storefront)/checkout/page.tsx` passes `await resolveCustomerStatus(vendor.id, signedInUserId)` inside the existing `if (!initialDiscountCode && vendor)` branch. A referral code still wins, and no status query runs when one is present.
- The doc comment on `listLivePromotions` is updated: it said checkout deliberately omits the channel.

**Widget (R11, R13–R19):**

- `components/promotions/PromotionWidget.tsx`, a client component, mounted once in `components/layout/StorefrontChrome.tsx`.
- `FloatingContact` is wrapped in `<div className="contents [html[data-offers-open]_&]:hidden">`, and the rewards Suspense in the same wrapper with `max-md:`. The widget sets `data-offers-open` on `<html>` while expanded.
- This avoided editing `FloatingContact.tsx` and `RewardsLauncher.tsx`, which both contain `transition-all` and would otherwise have been "changed by this slice" under R20.

**Privacy (R23):** a new `<li>` after the filters entry in `app/(storefront)/privacy/page.tsx`. The tests `tests/privacy-cookies-section.test.tsx` (EXPECTED_ITEMS plus the names check) and `tests/storage-keys.test.ts` are extended.

**Docs (R24):**

- `docs/staff-playbook/staff-tabs-guide.md` 2.31.0. The Promotions section gets three paragraphs: where promotions appear, what Audience Segment does (using the form's real option labels), and codes applied automatically at checkout.
- `docs/shopper-help/shopping-guide.md` 1.14.0, an "Offers" bullet.
- `specs/design-system.md` 1.28.0. A paragraph under "Modal surfaces", and a new section, "Bottom floating surfaces: layer order".

**Tests:**

- New:
  - `tests/promotion-placement.test.ts`
  - `tests/promotion-eligibility.test.ts`
  - `tests/promotion-fingerprint.test.ts`
  - `tests/promotion-widget-routes.test.ts`
  - `tests/swipe.test.ts`
  - `tests/promotion-widget-session.test.ts`
  - `tests/customer-status-service.test.ts` (covers both R3 and R4)
  - `tests/promotion-widget-route.test.ts` (R8 and R9; the real service and ranking with mocked context, DB, auth and cart)
  - a shared fixture, `tests/fixtures/promotion-row.ts`
- Changed:
  - `tests/promotions-checkout.test.ts`: the existing 5 cases only gain the `RETURNING` status argument (their fixtures already had `WEBSITE`/`ALL`), plus a new describe block of 7 cases.
  - `tests/halal-claims.test.tsx`: one added mock, `getStorefrontSession` returning null (a guest), because it renders the landing page with each dependency mocked and the page gained one. No assertion changed.

**Gates run during Build** (not a validation: re-run them):

- `typecheck` and `lint`: green, after one justified eslint-disable (see Decisions).
- `format:check`: green.
- `npx vitest run --maxWorkers=4`: 558 files passed, 5 skipped, 0 failed.
- `npm run build`: green, and postbuild reported "194 client file(s) parse on Safari / iOS 15.4".
- Preview smoke on dev:
  - `GET /api/promotions/widget` returned `200` with `Cache-Control: private, no-cache, no-store, must-revalidate` and `{"promotions":[]}`. That list is correct: dev's only active promotion (Aheed "Weekend Meat Sale", a department one with a code) has ended.
  - The server-rendered `/` HTML contained none of "Show offers", "Offer 1 of", "Close offers" or "Hide this offer".

**Fix after validation run 1 (spec amended in `71c6747b`, owner decisions 20 Dec 2026):**

- **R19: the widget moved from `z-40` to `z-30`.** The cart drawer and the floating basket button render inside the sticky `<header>` (`components/layout/Header.tsx`, `sticky top-0 z-40`). That is a stacking context, so their own `z-50` only orders them within the header. A `z-40` widget later in the DOM painted over the open drawer, and on phones over the basket button. Both surfaces (tab and panel) are now `z-30`. `specs/design-system.md` records the header as a stacking context in the layer table. No other fixed or sticky storefront surface uses `z-30` or `z-40`.
- **R10/R14: automatic opening only on home, department and search pages.** `isAutoExpandRoute` was added to `lib/promotion-widget-routes.ts`. The component's auto-expand effect now keys on `mayAutoExpand = renders && isAutoExpandRoute(pathname)`. Arriving on a product page first leaves the session flag unset, and moving on to a department page flips `mayAutoExpand` to true, which runs the effect.
- **R24:** the spec commit replaced `plan.md`'s bare `<https://…>` autolink with a Markdown link. The MDX docs build failed on it.
- **Docs:** the staff guide (2.31.1), shopper guide (1.14.1), design system (1.28.1) and the CHANGELOG wording now say where the panel opens by itself.

## Decisions taken during the build

- **Layer (superseded).** The build placed the widget at `z-40`; see the fix above, now `z-30`.
- **Tab position.**
  - The collapsed tab sits on the right edge (`right-0`), at `bottom-[calc(9.5rem+safe-area)]`, or `10.5rem` from `sm`.
  - That is just above `FloatingContact`'s toggle, whose top edge is at 144 px, or 160 px from `sm`. This satisfies R19's no-intersection rule.
  - The bottom-right corner itself is taken by the floating cart button (`CartDrawerShell`, `bottom-6 right-6`, z-50).
- **Panel position.**
  - From 768 px the panel sits at `right-6 bottom-24`, so it is above the floating cart button.
  - Height is capped at `calc(100dvh - 16rem)`. On tablet landscape the cap is `min(80vh, 100dvh - 12rem)`.
  - `dvh` is supported from Safari 15.4, the browser floor.
  - The tablet layouts use `md:max-xl:portrait/landscape` variants, which match R18's conditions exactly.
- **Mobile sheet.**
  - `inset-x-0 bottom-0`, `max-h-[60vh]`.
  - Bottom padding is `calc(5rem + env(safe-area-inset-bottom))`. The floating cart button (z-50) stays above the sheet's bottom-right, and nothing interactive in the sheet sits under it.
- **No entry or exit animation.** The only transition is `motion-safe:transition-colors` on the tab. This is the simplest way to meet R20. No `transition-all` appears anywhere in the code.
- **Picture alt text** is `altText ?? ""`. The headline is already the dialog's heading, so falling back to it, as the carousel does, would make a screen reader read it twice.
- **Tab text.** The visible text is "Offers" plus a count badge. The accessible name is `aria-label="Show offers (N)"`, as R15 requires. The visible words are contained in that name (WCAG 2.5.3).
- **Swipe.** Pointer events on the panel (`pointerdown`/`pointerup`) and `touch-pan-y`, so the browser still scrolls vertically.
- **eslint-disable `jsx-a11y/no-noninteractive-element-interactions`** on the dialog div, for its Escape `onKeyDown` and the swipe handlers. Both have button equivalents. `PromotionHero.tsx` uses the same disable.
- **A materially edited hidden offer comes back on the next fetch.** The widget refetches on each move to a widget route. It does not poll.
- **Navigating with the panel expanded** to another widget page keeps it expanded. Leaving the widget pages collapses it.

## Deviations from the spec

- **R20 "No file added or changed by this slice contains `transition-all`".** Read literally, this fails on files that are not code, and in none of them is the word new styling:
  - the slice's own `plan.md`/`requirements.md`/`validation.md`, which mention the rule;
  - the generated `app/(admin)/staff/runbook/docs.ts`, which embeds every spec's text, including this one (6 matches on `origin/staging`, 7 now);
  - `specs/design-system.md`, whose 2 existing mentions of the motion rule were already there on staging.

  No `.ts`/`.tsx` source file or `components`/`lib`/`app` code file added or changed by this slice contains it. The intent check is:

  ```sh
  git diff --name-only origin/staging -- '*.tsx' '*.ts' ':!app/(admin)/staff/runbook/docs.ts' | xargs grep -l transition-all
  ```

  It prints nothing.
- **R12 grep "lists only" 4 files.** It also lists the generated `app/(admin)/staff/runbook/docs.ts`, because the spec's `plan.md` text names `store_promo_widget` and that file is generated from the specs. No code file outside the four reads or writes the cookie. `components/promotions/PromotionWidget.tsx` reaches it only through `lib/promotion-widget-session.ts` and names it only in a comment.

## Known-shaky areas

- **Nothing visual has been seen in a browser yet.** Dev has no live widget promotion, so these are unexercised:
  - the R18 layouts at 375×667, 768×1024, 1024×768, 1280×800 and 1440×900;
  - "the panel's top edge is below the header";
  - R19 tab and `FloatingContact` intersection;
  - the 44 px targets;
  - auto-expansion after the cookie banner (R14);
  - focus handling (R15);
  - swipe (R17).

  The header's real height decides whether `100dvh - 16rem` is enough clearance. Measure it at 1280×800 and 1024×768.
- **The `contents` wrapper with the `[html[data-offers-open]_&]:hidden` arbitrary variant** (Tailwind 4) is unproven in a real browser.
  - Check that `FloatingContact` disappears while the panel is open, and that `RewardsLauncher` disappears only below 768 px.
  - `RewardsLauncher` renders only for a vendor with loyalty switched on.
- **Auto-expand with an answered consent cookie.** `readBrowserConsent()` reads the new name, then the legacy name. If the banner is reopened through "Cookie settings" while a choice is stored, the widget does not wait. That is acceptable, because the shopper opened the banner themselves.
- **Cross-tab state.** The session is re-read from the cookie on each fetch and inside `expandOnce`. A second tab opened after the first auto-expanded must not expand again: check this in a real browser (R14).
- **Checkout (money path).**
  - Unit-tested only, so far. The R25 staging test-card matrix (guest ALL, guest NEW_CUSTOMER, signed-in new, returning, and typed codes in each case) has not been run. It needs the staging test promotions A–E from `validation.md`.
  - `resolveCustomerStatus` runs against `getPrisma()` (HTTP adapter). Its reads are plain `findFirst`/`findUnique`, with no error-code branching.
- **`getCartRepository().getSummary()` in the endpoint** runs a full cart summary per widget fetch, which happens on each shop-page navigation. It is read-only and creates no cookie or row (`lib/cart-identity.ts`), but it adds latency to the widget, not to the page.
- **Main checkout drift.** The main checkout `E:\GitRepositories\shoplocal` is on `main` with uncommitted changes, parked by the owner. Its `package.json`/`schema.prisma` differ from staging, which is why this worktree has its own `npm ci` rather than a `node_modules` junction.
- **Deferred, filed:** the cookie banner's one-line summary does not mention `store_promo_widget` (#1884, Backlog, P10).
- **The branch is not pushed yet.** The pre-push Gate 4 hook needs the CHANGELOG, which lands in the build-notes commit.

## Flash Deals amendment (20 Dec 2026, after the staging merge)

Built on `feature/1872-flash-deals-tab`, branched from `origin/staging` at `ae5a5ae9` (after PR
#1885 squash-merged the first version, and PR #1886 the staging record), in the same worktree.
Spec amendment `3d63cd80` (plan v1.2.0), build `ff6ab97e`. No migration.

### What changed and why

The owner asked for a vertical **Flash Deals** tab in the middle of the right edge, with a
slide-out panel, slim scrollbar and subtle motion. Then, so the "Flash" label is truthful under UK
consumer law, only genuine flash deals go in the panel and everything else goes to the carousel.
Then, from their follow-up questions: deals in their final 72 hours join the panel as
**Ending soon**, and new deals get a carousel **New** badge (no separate tab).

- **`lib/promotion-placement.ts` (R1, R29, R30):**
  - `flashDealIssue` checks the rules in order: no code → no dates → code outlives deal → code
    starts late → longer than 72 h. Putting "too-long" last means a long deal that passes the
    code rules is exactly the one that can be "ending-soon".
  - `dealKind(p, now)` and `promotionPlacement(p, now)`.
  - `placementSummary` builds the staff line. `ukDateTime` formats `Europe/London` time through
    `Intl` `formatToParts`, so the output does not depend on the server's time zone or on ICU
    punctuation.
  - `isNewPromotion`.
- **`lib/repositories/promotions.ts`:** `discountCode` now selects `startsAt`, `endsAt`, `isActive`
  and `remainingRedemptions` (the select and the `PromotionRow` type). This is additive, so
  checkout and the staff pages are unaffected.
- **`lib/landing-promotion-cache.ts` (R7):** the cache name changes from `-v1` to `-v2` and nothing
  else. The reviver already restores `startsAt`/`endsAt` at any depth (JSON.parse calls the
  reviver for nested keys too). A test proves this for `discountCode`.
- **Request time instead of fixed placement:** `selectCarouselPromotions(rows, status, now)` and
  `rankWidgetPromotions(..., now)`. The landing page passes `now`, so cached rows are still placed
  at the request time and a long deal leaves the carousel the moment its final 72 h begin.
- **Endpoint (R8):**
  - `getWidgetPromotionsForVisitor` drops rows whose code cannot be redeemed now
    (`isDealCodeUsable`: inactive, not started, ended or used up) before ranking.
  - `WidgetPromotion` gains `kind` and `endsLabel` ("Ends Tue 22 Dec, 11:59 pm").
  - "offer" becomes "deal" in `addMoreLabel`.
- **`components/promotions/PromotionWidget.tsx` (R15-R20, R28):**
  - One fixed strip (`right-0 top-1/2 -translate-y-1/2`) holds the tab and then the panel.
  - **Closed:** the strip is translated by `calc(100% - 2rem)` (phones) or
    `calc(100% - 2.75rem)` (768 px and up), so only the tab shows. The panel is `invisible`, and
    its `transition-[visibility]` keeps it visible until the slide-out finishes.
  - **The tab:** a `<button>` with `aria-expanded`/`aria-controls`, and a vertical text span
    (`[writing-mode:vertical-rl]`). Its chevron flips direction. On phones it is 32 px wide, with
    a 12 px transparent `::before` hit area to its left (44 px in all).
  - **The panel's height** is capped in script from the header's measured bottom and a 96 px
    basket-button clearance, re-measured on resize and scroll.
  - **Inside the panel:** the content scrolls inside `.thin-scrollbar`, and a deal change re-keys
    the content so `motion-safe:animate-[deal-fade_200ms_ease-out]` plays. Ending soon deals get a
    badge, and every deal shows its end time (clock icon). There is no countdown.
- **`app/globals.css`:** `.thin-scrollbar` (6 px, `--color-primary-muted` thumb) and
  `@keyframes deal-fade`.
- **Carousel (R30):** `app/(landing)/page.tsx` computes `newPromotionIds` at request time.
  `PromotionHero` takes `newPromotionIds` (default `[]`) and renders a white "New" pill before
  the staff badge.
- **Staff list (R29):** each promotion on `/staff/promotions` gets a "Shows as: ..." line. The
  page's auth and refusal branch are untouched.
- **Copy:**
  - privacy wording now says "Flash Deals panel" and "deals" (test updated to match);
  - comments in route, eligibility, routes, session, checkout, repository and storage-keys say
    "Flash Deals panel";
  - the endpoint's error log reads "Flash Deals could not be read".
- **Docs:**
  - staff guide 2.32.0: the placement explanation, a "Shows as" table, and a new sub-section
    **Flash Deals and UK consumer law** at the end of Promotions;
  - shopper guide 1.15.0;
  - design system 1.29.0: the layer table becomes "Floating surfaces", plus a paragraph on the
    tab and panel;
  - CHANGELOG has a new entry.
- **Tests:**
  - `promotion-placement` rewritten: R1 cases, the ending-soon window, the reasons map,
    `placementSummary`, `isNewPromotion`;
  - eligibility rank and carousel cases use a new `flashRow` fixture and `FIXTURE_NOW`;
  - widget route: fake `Date` pinned to `FIXTURE_NOW`; new cases for `kind`/`endsLabel`, the
    unusable codes, ending soon, and GMT/BST labels;
  - landing cache: a nested-date case;
  - new `promotion-hero-new-badge.test.tsx`;
  - fingerprint fixture gains the code fields.

### Decisions taken during the build

- **`tests/promotions-checkout.test.ts` changes only its `mockPromo` helper:** it fills in the
  code's validity fields (`CODE_VALIDITY`) and leaves every case untouched. That keeps R21's
  "existing cases change only by..." true, since auto-apply never reads those fields.
- **The tab stays rendered while open and closes the panel** (R15), instead of hiding as in the
  first version, so it works as a disclosure button.
- **`invisible` instead of `inert` for the closed panel:** `inert` needs Safari 15.5 and the
  floor is 15.4. Recorded in `specs/design-system.md`.
- **The header is measured in script** (`document.querySelector("header")`), because its height
  varies by vendor banner and breakpoint, so no CSS constant clears it reliably.
- **`kind` falls back to `"flash"` in `toWidgetPromotion`.** It is only called for rows the
  ranking placed in the panel, so the fallback is never taken.

### Deviations from the spec

- **R20 step 4 reads the wrong element, and Tailwind 4 names more properties than the step
  expects:**
  - The element that slides is the fixed strip, the dialog's parent. The dialog itself
    transitions only `visibility`. Read `transitionProperty` on
    `dialog.parentElement` and on the tab.
  - Tailwind 4's translate utilities set the CSS `translate` property, not `transform`. So
    `motion-safe:transition-transform` reads as `transform, translate, scale, rotate`.
  - Both are compositor-only and move no layout, which is what the row is for.
- **R18 "tablet landscape" keeps the old picture-beside layout** (`md:max-xl:landscape:`), as
  the table says.

### Known-shaky areas

- **Nothing in the new design has been seen in a browser.** These need a real-browser pass:
  - the slide, the closed position at both tab widths, and the 32 px tab's extended hit area;
  - the vertical text in Safari;
  - the measured height cap against a real header;
  - the R18 console checks at the five viewports.

  This Chrome's viewport is fixed at 1280x551, so the phone and tablet sizes still need a device
  or device mode.
- **`scroll` re-measuring** runs `getBoundingClientRect` on every scroll event (passive) while
  the widget renders. It is cheap, but watch for jank on low-end phones.
- **The New badge's contrast** (white pill, primary text) on SriMart's carousel tones: check it.
- **Ending soon at the boundary:** a long deal crosses into the panel at `endsAt - 72 h` on the
  next request. The cached carousel rows are re-placed per request, but the panel's fetch happens
  only on page navigation, so an open page does not move a deal until the next navigation.
  That is expected.
- **The staff list's "moves to Flash Deals as Ending soon on ..."** is computed at page render, in
  UK time.
- **Test data for validation** needs past start dates for E and G. If the staff form refuses
  them, a guarded staging script must set them (`validation.md`, "Test data").
- **The staff guide's sanity-check "Last run" line** still describes the first version (PR
  #1885). Update it after this ships.
- **Full suite:** one unrelated timing flake (`email-allowlist-client-setup`, 7.7 s) failed under
  load. It passed alone in 1.7 s. With it, 559/560 files and 7900/7902 tests passed (1 skipped).

### Fix after validation run 3 (20 Dec 2026)

Both fixes are on the spec as amended in `19a8583e`:

- **R15, focus on opening.** The panel's `motion-safe:transition-[visibility] duration-300` also
  applied on opening. The heading was still `visibility: hidden` when the focus effect ran, so
  `focus()` failed and focus stayed on the tab. The visibility transition now applies only in the
  closed state's classes: opening is visible at once, and closing still waits for the slide-out
  before hiding. This was a root-cause fix in `PromotionWidget.tsx`; no validation row changed.
- **R19, the contact menu.**
  - `FloatingContact` sets `data-contact-open` on `<html>` while its menu is open (an effect with
    cleanup), and the widget's strip hides on `[html[data-contact-open]_&]:hidden`.
  - The two can't be open together the other way round, because the contact control is already
    hidden while the panel is open.
  - New test: `tests/floating-contact-open-attribute.test.tsx`.
  - Design system 1.29.1; CHANGELOG line added.
