# Promotions corner widget with audience-aware eligibility (requirements / acceptance criteria)

Closes `#1872` and resolves `#1876`, slice B of the owner-approved promotions UX work. Slice A,
`#1871`, is the base. Genuine Flash Deals (R1: a discount code, and fixed dates no more than 72 hours
apart) move from the landing carousel into an auto-expanding Flash Deals panel on the right edge;
every other promotion stays in the carousel. One fail-closed customer-type rule governs the carousel, the
widget and checkout auto-apply. Rationale, the cookie-rule basis and exclusions are in `plan.md`.
Paths are relative to the repository root. "Widget promotion" and "carousel promotion" mean the
result of R1.

## Placement and eligibility

R1. **Only a genuine Flash Deal goes in the panel.** (Amended 20 Dec 2026, owner decision: the
    panel is titled "Flash Deals". So it shows only promotions whose time limit is real, as UK
    consumer law requires; every other promotion goes to the carousel. The legal basis is in
    `plan.md`.)

    `lib/promotion-placement.ts` exports `FLASH_DEAL_MAX_HOURS = 72` and
    `flashDealIssue(p)`. It returns `null` when the promotion qualifies, and otherwise the first
    unmet rule, in this order:
    1. `"no-code"`: `p.discountCodeId` is null, or the joined `discountCode` is missing. A Flash
       Deal must carry a real saving.
    2. `"no-dates"`: `p.startsAt` or `p.endsAt` is null.
    3. `"code-outlives-deal"`: the code has no `endsAt`, or its `endsAt` is later than `p.endsAt`.
       Otherwise the saving would still be available after the stated end.
    4. `"code-starts-late"`: the code's `startsAt` is later than `p.startsAt`. Otherwise the deal
       could not be used when it is shown.
    5. `"too-long"`: `p.endsAt − p.startsAt` is more than `FLASH_DEAL_MAX_HOURS` hours.

    It also exports `dealKind(p, now)` (amended 20 Dec 2026, owner decision: deals in their final
    days join the panel as **Ending soon**). It returns:
    - `"flash"` when `flashDealIssue(p) === null`;
    - `"ending-soon"` when `flashDealIssue(p) === "too-long"` and `now` is at or after
      `p.endsAt − FLASH_DEAL_MAX_HOURS` hours and before `p.endsAt`. That is a deal in its final
      72 hours that passes every other rule, so its stated end is real;
    - `null` otherwise.

    `promotionPlacement(p, now)` returns `"widget"` exactly when `dealKind(p, now) !== null`, and
    `"carousel"` otherwise. The promotion's target (store-wide, department, product or bundle)
    plays no part. `tests/promotion-placement.test.ts` asserts:
    - each issue on its own;
    - the order when several apply;
    - exactly 72 hours qualifies as flash, and 72 hours plus 1 ms does not;
    - a code ending exactly at `p.endsAt` qualifies;
    - one qualifying fixture per target (store-wide, department, product, bundle);
    - for a 7-day deal with a valid code: carousel until 72 hours before its end, `"ending-soon"`
      from exactly that instant, carousel again once it has ended;
    - a long deal whose code outlives it is never `"ending-soon"`.

R2. `lib/promotion-eligibility.ts` exports the type
    `CustomerStatus = { known: false } | { known: true; hasCompletedOrder: boolean; loyaltyMember: boolean }`
    and `isPromotionEligible(p, status)`. It returns `true` only when `p.channel === "WEBSITE"`
    and one of these holds:
    - `audienceSegment` is `ALL`;
    - `NEW_CUSTOMER` with `status.known && !status.hasCompletedOrder`;
    - `RETURNING_CUSTOMER` with `status.known && status.hasCompletedOrder`;
    - `LOYALTY_MEMBER` with `status.known && status.loyaltyMember`.

    `tests/promotion-eligibility.test.ts` asserts:
    - every segment × status case, with **unknown** status eligible for `ALL` only;
    - a non-`WEBSITE` promotion is ineligible for every status.

R3. `lib/repositories/customer-status.ts` exports
    `getCustomerStatus(prisma, vendorId, userId): Promise<CustomerStatus>`, which runs only reads
    scoped to `vendorId`. Its result is `{ known: true, hasCompletedOrder, loyaltyMember }`:
    - `hasCompletedOrder` is true when the user has at least one `Order` for the vendor whose
      `status` is not `PENDING_PAYMENT` or `CANCELLED`;
    - `loyaltyMember` is true when a `LoyaltyAccount` exists for `(vendorId, userId)` **and**
      that vendor's `VendorConfig.loyaltyEnabled` is true.

    The module passes `tests/repository-purity.test.ts` and
    `tests/repository-client-injection.test.ts` unchanged.

R4. `lib/customer-status-service.ts` exports `resolveCustomerStatus(vendorId, userId)`:
    - With `userId === null` it returns `{ known: false }` and runs no query.
    - When the repository call throws, it returns `{ known: false }` and logs the error.
    - Otherwise it returns the repository result, read through `getPrisma()`.

    `tests/customer-status-service.test.ts` covers all three cases, including that no query runs
    for a guest.

R5. `lib/promotion-eligibility.ts` also exports `rankWidgetPromotions(rows, status, basket, now, limit = 4)`.
    `basket` is `{ categoryIds: ReadonlySet<string>; subtotalPence: number }`. The function:
    1. keeps only rows with placement `"widget"` that are `isPromotionEligible`;
    2. sorts by four keys:
        1. audience relevance: segment other than `ALL` first;
        2. basket relevance: `categoryId` in `basket.categoryIds` first;
        3. `priority`, descending;
        4. `createdAt`, descending;
    3. returns at most `limit` rows.

    `tests/promotion-eligibility.test.ts` asserts each key with fixtures where the earlier key
    overrides the later one. One fixture checks that a priority-1 `NEW_CUSTOMER` promotion ranks
    above a priority-9 `ALL` promotion for a known new customer. The limit of 4 is also asserted.

R6. `lib/promotion-fingerprint.ts` exports `promotionFingerprint(p)`, which returns 8 lowercase hex
    characters computed from:
    - `headline`, `subtitle`, `imageKey`, `badgeText`, `callToActionText`, `linkUrl`;
    - the discount code's `code`, `kind`, `value` and `minSubtotalPence` (or nulls).

    `tests/promotion-fingerprint.test.ts` asserts that:
    - changing any one of those inputs changes the result;
    - changing `priority`, `startsAt`, `endsAt`, `isActive`, `audienceSegment`, `channel` or
      `updatedAt` does not.

## Carousel

R7. `lib/promotion-eligibility.ts` exports `selectCarouselPromotions(rows, status, now)`.
    (Amended 20 Dec 2026: the cached rows now carry the code's dates, so the cache key's version
    goes from `-v1` to `-v2`. That makes old cached rows, which lack those dates, unreachable.) It returns,
    in the input order, the rows for which
    `promotionPlacement(row, now) === "carousel" && isPromotionEligible(row, status)`. `now` is the
    request time, so a deal leaves the carousel the moment its final 72 hours begin, even when
    the rows came from the landing cache.

    `app/(landing)/page.tsx` passes `PromotionHero` the result of
    `selectCarouselPromotions(livePromotions, status, now)`. `status` comes from
    `resolveCustomerStatus(vendorId, session?.user?.id ?? null)`, using `getStorefrontSession()`.

    `lib/promotions-service.ts` is unchanged. The only change to `lib/landing-promotion-cache.ts`
    is the cache name, `aheed-landing-promotions-v1` → `-v2`.

    `lib/repositories/promotions.ts` adds the code's `startsAt`, `endsAt`, `isActive` and
    `remainingRedemptions` to the selected `discountCode` fields and the `PromotionRow` type. The
    cache's date reviver already restores `startsAt` and `endsAt` by field name at any depth;
    `tests/landing-promotion-cache.test.ts` (new or extended) asserts that a nested
    `discountCode.endsAt` comes back as a `Date`.

    `tests/promotion-eligibility.test.ts` asserts on mixed fixtures that:
    - no widget-placed or ineligible row is returned;
    - eligible carousel rows keep their order.

## Endpoint

R8. `GET /api/promotions/widget` (`app/api/promotions/widget/route.ts`) responds `200` with JSON
    `{ promotions: WidgetPromotion[] }` and the header
    `Cache-Control: private, no-cache, no-store, must-revalidate`.

    It builds the list from:
    - `listLivePromotions(prisma, vendorId, now, 50, "WEBSITE")`;
    - the visitor's status (R4), with the session read as `app/api/rewards/route.ts` reads it;
    - the visitor's cart via `getCartIdentity()` and `getCartRepository().getSummary()`. Basket
      `categoryIds` holds each line product's category and that category's parent.

    These are passed through `rankWidgetPromotions`. Before ranking, the endpoint drops any Flash
    Deal whose code cannot be used right now: it is inactive, its `startsAt` is in the future, its
    `endsAt` has passed, or `remainingRedemptions` is `0`. A deal that cannot be had must not be
    advertised. Each `WidgetPromotion` has exactly these fields:
    - `id`, `headline`, `subtitle`, `badgeText`;
    - `ctaLabel` and `href`, from `lib/promotion-cta.ts` `promotionLabel` and `promotionHref`;
    - `imageUrl`: `CDN_BASE_URL` + key, or `null`;
    - `altText`;
    - `addMoreLabel` (R9);
    - `kind`: `"flash"` or `"ending-soon"`, from `dealKind` (R1);
    - `endsLabel`: `"Ends "` followed by the promotion's `endsAt` in the `Europe/London` time zone,
      formatted as weekday, day, month and 12-hour time (for example `"Ends Sun 22 Dec, 11:59 pm"`).
      `tests/promotion-widget-route.test.ts` covers a GMT and a BST instant;
    - `fingerprint` (R6).

    With no tenant, or on any thrown error, it responds `200` `{ "promotions": [] }` and logs the
    error. It performs no database write. `tests/promotion-widget-route.test.ts` covers the
    success shape, the empty cases, the header and the at-most-4 limit.

R9. `addMoreLabel` is `"Add £X more to use this deal"`, with `X` formatted by `formatPrice`, when
    the promotion's discount code has `minSubtotalPence > basket.subtotalPence`. `X` is
    `minSubtotalPence − subtotalPence`, and `subtotalPence` is `CartSummary.subtotalPence`, the
    pre-discount subtotal. Otherwise `addMoreLabel` is `null`. Unit tests cover below, equal to and
    above the minimum.

## Widget: visibility, session memory, automatic expansion

R10. `lib/promotion-widget-routes.ts` exports `isWidgetRoute(pathname)`.
     - It is true for `/`, `/categories`, `/categories/…`, `/search`, `/products/…`, `/bundles`
       and `/bundles/…`.
     - It is false for everything else.

     `tests/promotion-widget-routes.test.ts` asserts true for each of those, and false for:
     - `/cart`, `/checkout`, `/checkout/AHE-1`, `/account`, `/account/orders`;
     - `/login`, `/register`, `/orders/x`, `/privacy`, `/help`, `/whatsapp-offers`.

     The same module exports `isAutoExpandRoute(pathname)` (owner decision, 20 Dec 2026): true for
     `/`, `/categories`, `/categories/…` and `/search`, false everywhere else, including
     `/products/…`, `/bundles` and `/bundles/…`. Product and bundle pages show the tab but never
     open the panel by themselves, so the panel never covers a page's add-to-basket control unasked.
     The test asserts both sets.

R11. `components/promotions/PromotionWidget.tsx` (a client component) is rendered exactly once,
     inside `components/layout/StorefrontChrome.tsx`. It renders nothing in two cases:
     - `isWidgetRoute(usePathname())` is false;
     - the endpoint returned no promotion that the visitor has not hidden (R13).

     It requests `/api/promotions/widget` only after mount, and again when the pathname changes
     to another widget route. Neither server-rendered HTML contains its markup.

R12. `lib/storage-keys.ts` exports `PROMO_WIDGET_COOKIE = "store_promo_widget"`.
     `lib/promotion-widget-session.ts` serialises and parses the cookie value.

     The value holds:
     - a version;
     - an auto-expanded flag;
     - up to 20 `id~fingerprint` pairs. The oldest pair is dropped when a 21st is added.

     The cookie is written as `store_promo_widget=<value>; path=/; SameSite=Lax; Secure`, with
     **no** `Max-Age` and **no** `Expires`. A malformed or foreign value parses as empty.
     `tests/promotion-widget-session.test.ts` asserts:
     - the round trip;
     - the 20-pair cap;
     - malformed input;
     - that the written attribute string contains neither `max-age` nor `expires` (any case).

     `git grep -n "PROMO_WIDGET_COOKIE\|store_promo_widget" -- app lib components` lists only
     `lib/storage-keys.ts`, `lib/promotion-widget-session.ts`,
     `components/promotions/PromotionWidget.tsx` and `app/(storefront)/privacy/page.tsx`.

R13. **Hide this offer.**
     - Activating "Hide this offer" adds the shown promotion's `id~fingerprint` to the cookie and
       removes it from the stack for the rest of the session.
     - On a later response, a promotion is treated as hidden only when its `id` **and**
       `fingerprint` both match a stored pair. A materially edited promotion (new fingerprint,
       R6) is shown again.
     - When every returned promotion is hidden, the widget renders nothing.

R14. **Automatic expansion.** The widget expands by itself, showing the first non-hidden promotion,
     only when all of these hold:
     - `isAutoExpandRoute(pathname)` is true (R10);
     - at least one non-hidden promotion was returned;
     - the cookie's auto-expanded flag is not set;
     - the cookie banner is not displayed. Either `store_cookie_consent` is already present, or
       `CONSENT_CHANGE_EVENT` has fired on this page; in that case expansion happens at that
       moment.

     It sets the auto-expanded flag at the moment it expands, and only then: visiting a product or
     bundle page first leaves the flag unset, so the next home, department or search page in the
     session opens it. It never expands by itself again in
     the same browser session:
     - not after closing;
     - not after navigating to another page;
     - not after a full reload;
     - not in another tab.

     The automatic expansion does not move keyboard focus.

R15. **The Flash Deals tab, close and reopen.** (Amended 20 Dec 2026, owner's design decision:
     the corner tab becomes a vertical **Flash Deals** tab on the right edge.)
     - The tab is a `<button>` fixed to the right edge of the viewport, its vertical centre at 50%
       of the viewport height, and it stays there while the page scrolls. Its visible text is
       "Flash Deals", set vertically (`writing-mode: vertical-rl`, reading top to bottom), with
       the count of non-hidden promotions and a chevron icon above the text. The chevron points
       left (`chevron-left`) while the panel is closed and right (`chevron-right`) while it is
       open. The chevron and count are `aria-hidden`.
     - The tab's accessible name is `"Flash deals (N)"`, where N is the count of non-hidden
       promotions. It carries `aria-expanded` (`"true"` while open) and `aria-controls` naming
       the panel.
     - The tab stays attached to the panel's left edge and moves with it. Activating it while
       closed opens the panel and moves focus to the panel's heading; activating it while open
       closes the panel and keeps focus on the tab.
     - The panel also has a close button labelled "Close flash deals", and Esc closes it while
       focus is inside it. Closing while focus is inside the panel returns focus to the tab.
     - Reopening shows the promotion that was showing when it closed, unless that promotion has
       since been hidden.

## Widget: presentation and controls

R16. The expanded panel:
     - is an element with `role="dialog"`, `aria-modal="false"` and `aria-labelledby` naming its
       visible heading (the promotion headline);
     - does **not** trap focus;
     - shows the label "Flash Deals" above a single promotion: picture, if any, with
       `object-contain` in its own area and no text over it; headline; subtitle; badge;
       `addMoreLabel` when non-null; `endsLabel`; one CTA link to `href` labelled `ctaLabel`;
       "Hide this deal". A deal of kind `"ending-soon"` also shows an "Ending soon" badge before
       any staff badge. There is no countdown timer;
     - shows a position indicator reading `"Deal N of M"` in an element with
       `aria-live="polite"`;
     - has previous and next buttons named "Previous deal" and "Next deal". Previous is
       disabled on the first promotion and next on the last.

     When `M` is 1, the indicator and both buttons are not rendered.

R17. `lib/swipe.ts` exports `classifySwipe(dx, dy)`:
     - `"next"` when `dx <= -40` and `|dx| > |dy|`;
     - `"previous"` when `dx >= 40` and `|dx| > |dy|`;
     - `null` otherwise.

     The panel applies it to pointer drags, so a horizontal swipe changes promotion and a
     vertical one never does. `tests/swipe.test.ts` covers the thresholds and a diagonal that is
     more vertical than horizontal.

R18. **Layouts.** (Amended 20 Dec 2026: a right-edge slide-out panel on every device.) On every
     device the panel is anchored to the right edge of the viewport, with rounded left corners
     (`rounded-l-2xl`). It slides in from the right when it opens and back out when it closes
     (R20). Its content scrolls inside it when it is taller than the space allows. Each layout is
     selected only by these media conditions:

     | Layout | Condition | Tab | Expanded panel |
     | --- | --- | --- | --- |
     | Mobile | width < 768 px | Visibly 32 px wide; hit area at least 44 px wide | `min(88vw − 32px, 360px)` wide. Picture above text. |
     | Tablet portrait | 768 ≤ width < 1280 px, orientation portrait | 44 px wide | 400 px wide. Picture above text. |
     | Tablet landscape | 768 ≤ width < 1280 px, orientation landscape | 44 px wide | 560 px wide. Picture beside text. |
     | Desktop | width ≥ 1280 px | 44 px wide | 400 px wide. Picture above text. |

     At 375 × 667, 768 × 1024, 1024 × 768, 1280 × 800 and 1440 × 900:
     - the tab and the expanded panel lie wholly inside the viewport, and the page has no
       horizontal scroll (`document.documentElement.scrollWidth <= innerWidth`);
     - the panel's top edge is at least 8 px below the header's bottom edge, so it never covers
       navigation. Its bottom edge is at least 8 px above the floating basket button's top edge
       whenever that button shows;
     - the collapsed tab's vertical centre is within 2 px of half the viewport height, before and
       after scrolling the page by 1000 px;
     - every control in the widget has a hit area of at least 44 × 44 CSS px.

R19. **Coexistence.**
     - The widget's outermost element uses `z-30`. (Amended 20 Dec 2026 from `z-40`: the cart
       drawer and the floating basket button render inside the sticky header's `z-40` stacking
       context, so a `z-40` widget later in the DOM painted over the open drawer.)
     - The cookie banner, `CartFeedback`, the cart drawer and the floating basket button render
       above it whenever they show. At 375 × 667 with the sheet open, the basket button's centre
       point hit-tests to the basket button, not the sheet.
     - While the panel is expanded, `FloatingContact`'s toggle is not visible. Below 768 px,
       `RewardsLauncher`'s control is not visible either. Both reappear on collapse.
     - With the panel collapsed, the tab's bounding box does not intersect any of these at any
       R18 viewport: `FloatingContact`'s toggle, the floating basket button, `RewardsLauncher`'s
       control or the cookie banner. On phones the tab covers a strip of page content at the right
       edge; the owner accepted that on 20 Dec 2026.
     - While `FloatingContact`'s menu is open, the Flash Deals tab is not visible. It reappears when
       the menu closes. (Owner decision, 20 Dec 2026, validation run 3: the open menu's buttons
       covered the tab's left edge.) `FloatingContact` sets `data-contact-open` on `<html>` while
       its menu is open, and the widget hides on that attribute, mirroring `data-offers-open`.

R20. **Motion, icons, copy.**
     - No file added or changed by this slice contains `transition-all`. Every widget transition
       or animation class carries `motion-safe:`, so reduced motion shows none.
     - With motion allowed:
       - the panel and the attached tab slide on `transform` only, in 250–350 ms with an ease-out
         curve;
       - changing deal fades the content in over at most 200 ms;
       - hovering the collapsed tab moves it at most 4 px to the left;
       - nothing loops or plays by itself, apart from the session's one automatic opening (R14).
     - Icons come only through `<Icon name="…" />`, so `tests/icon-imports.test.ts` passes. Any
       new registry key is followed by `npm run icons:build`, and the generated file is
       committed.
     - The widget contains no vendor name and no grocery wording. All its text is generic, as
       above, or comes from the promotion row.

## Checkout auto-apply

R21. `resolveAutoPromotionAtCheckout(prisma, vendorId, cartProductIds, status, now = new Date())`
     in `lib/promotions-checkout.ts`:
     - calls `listLivePromotions(prisma, vendorId, now, 10, "WEBSITE")`;
     - skips every promotion for which `isPromotionEligible(p, status)` is false;
     - is otherwise unchanged (product, then department, then store-wide matching, in priority
       order).

     `getAutoPromotionForCheckout` takes and passes the status. `app/(storefront)/checkout/page.tsx`
     computes it with `resolveCustomerStatus(vendor.id, signedInUserId)`.

     `tests/promotions-checkout.test.ts` keeps every existing case with the same expected results.
     The only edits to those cases are:
     - the status argument, as a known returning, non-loyalty customer;
     - `channel: "WEBSITE"` and `audienceSegment: "ALL"` on fixtures that lack them.
     It adds cases asserting that:
     - a `WHATSAPP` promotion is not auto-applied;
     - a `NEW_CUSTOMER` promotion is not auto-applied for an unknown visitor, and is for a known
       new customer;
     - a `RETURNING_CUSTOMER` promotion applies only to a known returning customer;
     - a `LOYALTY_MEMBER` promotion applies only to a known loyalty member;
     - an ineligible higher-priority promotion is skipped in favour of an eligible lower-priority
       one.

R22. **The manual-code path is unchanged.**
     `git diff --stat origin/staging -- lib/discounts.ts lib/discounts-service.ts lib/checkout-code-preview.ts lib/checkout-preview-service.ts lib/discount-code-throttle-service.ts lib/repositories/discounts.ts lib/repositories/discount-code-throttle.ts lib/repositories/orders.ts`
     prints nothing. These test files are unchanged and pass:
     - `tests/discounts.test.ts`, `tests/discounts-preview.test.ts`,
       `tests/discounts-repository.test.ts`;
     - `tests/checkout-code-apply.test.tsx`, `tests/checkout-prefilled-code.test.tsx`;
     - `tests/discount-code-throttle.test.ts`.

     On the checkout page, a code typed by the shopper is previewed and accepted or refused
     exactly as before, whatever the shopper's status or the code's promotion channel. A
     referral-cookie code still takes precedence over auto-apply, as now.

## Privacy, docs and gates

R23. `app/(storefront)/privacy/page.tsx` lists `store_promo_widget` in the "Cookies and Local
     Storage" section, rendered from `PROMO_WIDGET_COOKIE`. The description states:
     - it remembers, for the browser session only, that the Flash Deals panel has opened and
       which deals the visitor hid;
     - it is deleted when the browser closes;
     - it holds no personal information.

     `tests/privacy-cookies-section.test.tsx` and `tests/storage-keys.test.ts` cover the new key.

R24. **Docs.** Each changed doc gets its `updated:` and `version:` front-matter bumped, and
     `npm run kms:check-generated` exits 0.
     - `docs/staff-playbook/staff-tabs-guide.md`, Promotions section, states:
       - which promotions appear in the carousel and which in the offers widget (the R1 rule in
         plain words);
       - what each customer type means, including that a guest or unrecognised visitor sees only
         "All customers" promotions;
       - that checkout applies a promotion's code automatically only for Website Storefront
         promotions the customer qualifies for.
     - The staff guide's Promotions section has a sub-section **"Flash Deals and UK consumer
       law"**, written for staff who create promotions. It:
       - says what makes a promotion a Flash Deal (R1), when a longer deal joins the panel as
         **Ending soon**, what the carousel's **New** badge means (R30), and how to read the
         placement line (R29);
       - sets out the legal basis in plain words, with links to the DMCC Act 2024 Schedule 20
         paragraph 7, the CMA's CMA207 guidance and its urgency-claims guidance;
       - lists what staff must not do:
         - extend a live Flash Deal or Ending soon deal;
         - re-run the same deal, or a substantially similar one, straight after it ends;
         - reissue a code to keep a "limited" offer going;
         - put "flash" or "ends soon" wording in a carousel promotion's text;
         - quote a "was" price that was not genuinely charged;
       - says this is guidance, not legal advice, and to ask before running anything unusual.
     - `docs/shopper-help/shopping-guide.md` says how to open, browse, close and hide deals in the
       Flash Deals panel.
     - `specs/design-system.md` records:
       - the floating-surface layer order (R19);
       - that the widget is a non-modal surface that does not trap focus;
       - the right-edge tab and slide-out panel (R15, R18);
       - the thin-scrollbar class (R28), for the Flash Deals panel only.

R25. Staging regression is recorded in `validation.md` with expected and actual totals. It runs on
     `aheed-staging.merqify.com` with test-card payments, for:
     1. a guest with an `ALL` store-wide code promotion: auto-applied;
     2. a guest with only a `NEW_CUSTOMER` code promotion: not auto-applied, and typing the code
        still works;
     3. a signed-in customer with no completed order: the `NEW_CUSTOMER` promotion is
        auto-applied;
     4. a signed-in returning customer: the `NEW_CUSTOMER` promotion is not auto-applied, and a
        `RETURNING_CUSTOMER` one is;
     5. a typed code in each of cases 1–4, accepted or refused exactly as the code's own rules
        say.

     The widget's visibility and layouts (R10–R19) are also checked on `srimart-staging.merqify.com`.

R26. `CHANGELOG.md` updated (Gate 4).

R27. `lint`, `typecheck`, `test` (run as `npx vitest run --maxWorkers=4`) and `format:check` all
     remain green after this slice. `npm run build` also succeeds, including its `postbuild`
     iOS 15.4 syntax check.

R28. **Slim scrollbar, panel only.** `app/globals.css` defines a `.thin-scrollbar` class with:
     - `scrollbar-width: thin`;
     - a `scrollbar-color` built from design tokens: a muted thumb on a transparent track;
     - `::-webkit-scrollbar` rules at most 6 px wide, with a rounded thumb.

     The panel's scrolling element carries it. `git grep -n "thin-scrollbar" -- app components lib`
     lists only `app/globals.css` and `components/promotions/PromotionWidget.tsx`.

R29. **Staff see where each promotion goes, and why.** On `/staff/promotions`, each promotion in
     the list shows a placement line:
     - "Flash Deal" when `dealKind` is `"flash"`;
     - "Flash Deals panel · Ending soon" when `dealKind` is `"ending-soon"`;
     - otherwise "Carousel", followed by the plain-words reason for its issue:
       - `no-code`: "no discount code";
       - `no-dates`: "no start and end date";
       - `code-outlives-deal`: "its code stays valid after the deal ends";
       - `code-starts-late`: "its code starts after the deal";
       - `too-long`: "runs longer than 72 hours". When the deal has not yet ended, this is
         followed by "; moves to Flash Deals as Ending soon on <date and time>", which is
         `p.endsAt − 72 hours` in UK time.

     The reasons come from one map in `lib/promotion-placement.ts`, which a test checks covers
     every issue. The page stays a server component, and its `requireVendorRole` call and
     refusal branch are unchanged.

R30. **New deals get a "New" badge in the carousel.** (Owner decision, 20 Dec 2026.)
     `lib/promotion-placement.ts` exports `NEW_DEAL_DAYS = 3` and `isNewPromotion(p, now)`. It is
     true when the promotion's start, or its `createdAt` when `startsAt` is null, is at or before
     `now` and less than 3 days before it.

     `app/(landing)/page.tsx` computes, at request time, the ids of the carousel promotions for
     which it is true, and passes them to `PromotionHero`. `PromotionHero` shows a "New" badge on
     those slides, beside any staff badge, styled with design tokens. It does not compute dates
     itself, so server and client render the same.

     Tests assert:
     - in `tests/promotion-placement.test.ts`, the 3-day boundary, a future start, and the
       `createdAt` fallback;
     - in a `PromotionHero` test, that the badge renders only for the ids passed.

     "New" is a factual claim and makes no time-limit claim, so it never appears in the Flash
     Deals panel.
