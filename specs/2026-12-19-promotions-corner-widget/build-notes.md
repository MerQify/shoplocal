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
