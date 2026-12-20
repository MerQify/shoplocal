# Promotions corner widget with audience-aware eligibility (requirements / acceptance criteria)

Closes `#1872` and resolves `#1876`, slice B of the owner-approved promotions UX work. Slice A,
`#1871`, is the base. Store-wide and discount-code promotions move from the landing carousel into
an auto-expanding corner widget. One fail-closed customer-type rule governs the carousel, the
widget and checkout auto-apply. Rationale, the cookie-rule basis and exclusions are in `plan.md`.
Paths are relative to the repository root. "Widget promotion" and "carousel promotion" mean the
result of R1.

## Placement and eligibility

R1. `lib/promotion-placement.ts` exports `promotionPlacement(p)`, returning `"widget"` exactly
    when `p.productId === null && p.bundleId === null && (p.categoryId === null ||
    p.discountCodeId !== null)`, and `"carousel"` otherwise.
    `tests/promotion-placement.test.ts` asserts all 7 combinations:
    - store-wide with no code: widget
    - store-wide with a code: widget
    - category with a code: widget
    - category with no code: carousel
    - product (with or without a code): carousel
    - bundle: carousel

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

R5. `lib/promotion-eligibility.ts` also exports `rankWidgetPromotions(rows, status, basket, limit = 4)`.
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

R7. `lib/promotion-eligibility.ts` exports `selectCarouselPromotions(rows, status)`. It returns,
    in the input order, the rows for which
    `promotionPlacement(row) === "carousel" && isPromotionEligible(row, status)`.

    `app/(landing)/page.tsx` passes `PromotionHero` the result of
    `selectCarouselPromotions(livePromotions, status)`. `status` comes from
    `resolveCustomerStatus(vendorId, session?.user?.id ?? null)`, using `getStorefrontSession()`.

    `lib/landing-promotion-cache.ts` and `lib/promotions-service.ts` are unchanged:
    `git diff origin/staging -- lib/landing-promotion-cache.ts lib/promotions-service.ts` prints
    nothing.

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

    These are passed through `rankWidgetPromotions`. Each `WidgetPromotion` has exactly these
    fields:
    - `id`, `headline`, `subtitle`, `badgeText`;
    - `ctaLabel` and `href`, from `lib/promotion-cta.ts` `promotionLabel` and `promotionHref`;
    - `imageUrl`: `CDN_BASE_URL` + key, or `null`;
    - `altText`;
    - `addMoreLabel` (R9);
    - `fingerprint` (R6).

    With no tenant, or on any thrown error, it responds `200` `{ "promotions": [] }` and logs the
    error. It performs no database write. `tests/promotion-widget-route.test.ts` covers the
    success shape, the empty cases, the header and the at-most-4 limit.

R9. `addMoreLabel` is `"Add £X more to use this offer"`, with `X` formatted by `formatPrice`, when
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

R15. **Close and reopen.**
     - The expanded panel has a close button labelled "Close offers", and Esc closes it while
       focus is inside it. Closing collapses it to the folded-corner tab.
     - The tab is a `<button>` named `"Show offers"`, followed by the count of non-hidden
       promotions (for example `"Show offers (3)"`), which expands the panel.
     - Opening from the tab moves focus to the panel's heading. Closing while focus is inside
       returns focus to the tab.
     - Reopening shows the promotion that was showing when it closed, unless that promotion has
       since been hidden.

## Widget: presentation and controls

R16. The expanded panel:
     - is an element with `role="dialog"`, `aria-modal="false"` and `aria-labelledby` naming its
       visible heading (the promotion headline);
     - does **not** trap focus;
     - shows a single promotion: picture, if any, with `object-contain` in its own area and no
       text over it; headline; subtitle; badge; `addMoreLabel` when non-null; one CTA link to
       `href` labelled `ctaLabel`; "Hide this offer";
     - shows a position indicator reading `"Offer N of M"` in an element with
       `aria-live="polite"`;
     - has previous and next buttons named "Previous offer" and "Next offer". Previous is
       disabled on the first promotion and next on the last.

     When `M` is 1, the indicator and both buttons are not rendered.

R17. `lib/swipe.ts` exports `classifySwipe(dx, dy)`:
     - `"next"` when `dx <= -40` and `|dx| > |dy|`;
     - `"previous"` when `dx >= 40` and `|dx| > |dy|`;
     - `null` otherwise.

     The panel applies it to pointer drags, so a horizontal swipe changes promotion and a
     vertical one never does. `tests/swipe.test.ts` covers the thresholds and a diagonal that is
     more vertical than horizontal.

R18. **Layouts.** Each layout is selected only by these media conditions:

     | Layout | Condition | Expanded panel |
     | --- | --- | --- |
     | Mobile | width < 768 px | Full-width bottom sheet. Height at most 60% of the viewport. Bottom padding includes `env(safe-area-inset-bottom)`. |
     | Tablet portrait | 768 ≤ width < 1280 px, orientation portrait | Bottom-right panel, 400 px wide. Picture above text. |
     | Tablet landscape | 768 ≤ width < 1280 px, orientation landscape | Bottom-right panel, 560 px wide. Picture beside text. Height at most 80% of the viewport. |
     | Desktop | width ≥ 1280 px | Bottom-right panel, 400 px wide. Picture above text. |

     At 375 × 667, 768 × 1024, 1024 × 768, 1280 × 800 and 1440 × 900, the expanded panel and the
     tab lie wholly inside the viewport, and the page has no horizontal scroll
     (`document.documentElement.scrollWidth <= innerWidth`). The panel's top edge is below the
     header's bottom edge, so it never covers navigation. Every control in the widget is at least
     44 × 44 CSS px.

R19. **Coexistence.**
     - The widget's outermost element uses `z-30`. (Amended 20 Dec 2026 from `z-40`: the cart
       drawer and the floating basket button render inside the sticky header's `z-40` stacking
       context, so a `z-40` widget later in the DOM painted over the open drawer.)
     - The cookie banner, `CartFeedback`, the cart drawer and the floating basket button render
       above it whenever they show. At 375 × 667 with the sheet open, the basket button's centre
       point hit-tests to the basket button, not the sheet.
     - While the panel is expanded, `FloatingContact`'s toggle is not visible. Below 768 px,
       `RewardsLauncher`'s control is not visible either. Both reappear on collapse.
     - With the panel collapsed, the tab's bounding box does not intersect `FloatingContact`'s
       toggle at any R18 viewport.

R20. **Motion, icons, copy.**
     - No file added or changed by this slice contains `transition-all`. Every widget transition
       or animation class carries `motion-safe:`, so reduced motion shows none.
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
     - it remembers, for the browser session only, that the offers panel has opened and which
       offers the visitor hid;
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
     - `docs/shopper-help/shopping-guide.md` says how to open, browse, close and hide offers in the
       widget.
     - `specs/design-system.md` records the bottom floating-surface layer order (R19) and that the
       widget is a non-modal surface that does not trap focus.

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
