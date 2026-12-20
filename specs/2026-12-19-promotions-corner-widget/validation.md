# Promotions corner widget with audience-aware eligibility (validation)

> **Testing Strategy (Lean 80/20 Model)**
> Provide enough testing to give confidence without creating unnecessary or duplicate tests. Avoid testing the same behaviour multiple times at different levels unless doing so provides additional confidence.
>
> **The Main Principle:**
> - **Build:** Did we build the component correctly?
> - **Validate:** Does the feature work correctly in the real system?
> - **Release:** Is the complete system safe, reliable, and ready for users?

## Testing Areas

The rules live in pure modules (placement, eligibility, ranking, fingerprint, routes, cookie, swipe)
and are unit tested, so each rule is proven once. Two areas carry extra risk and get real-system
checks:

- **Checkout auto-apply** is a money path. It gets unit tests plus a staging test-card regression
  (R25), and the manual-code path is proven untouched by `git diff` plus unchanged tests (R22).
- **The widget** is a UI change across four layouts. It gets a real-browser pass covering what
  jsdom cannot: media queries, the session cookie's lifetime, focus, layering and swipe.
  Accessibility is checked in the same pass.

**Where the browser checks run.** Use `npm run preview` (`http://localhost:8787`) if the dev
database is reachable; the endpoint and the landing page read the database, so `npm run dev` is
not valid. Otherwise run them on `aheed-staging.merqify.com` after the `staging` merge. Record in
the result which one was used. The R25 rows run on staging only.

**Test data (staging, Aheed).** (Replaced 20 Dec 2026 for the Flash Deal rule, R1.) Create
these through `/staff/promotions` and `/staff/discounts`, all with channel **Website Storefront**,
and set every one **inactive** when validation ends. "Now" is when you create them. Each code's
start equals its promotion's start, and its end equals its promotion's end, unless the table says
otherwise.

| Name | Target | Code | Segment | Priority | Dates | Expected placement |
| --- | --- | --- | --- | --- | --- | --- |
| A | store-wide | `VALALL` (10%, min £0) | All customers | 5 | now → now + 48 h | Flash Deal |
| B | store-wide | `VALNEW` (£2 off, min £20) | New customers | 1 | now → now + 48 h | Flash Deal |
| C | store-wide | `VALRET` (5%) | Returning customers | 2 | now → now + 48 h | Flash Deal |
| D | one product (not in the R25 basket) | `VALPROD` (20%) | All customers | 9 | now → now + 24 h | Flash Deal |
| E | one department | none | All customers | 3 | none | Carousel: no discount code |
| F | store-wide | `VALWEEK` (5%) | All customers | 4 | now → now + 7 days | Carousel (with a **New** badge): runs longer than 72 hours |
| G | store-wide | `VALEND` (5%) | All customers | 6 | now − 4 days → now + 2 days | Flash Deals panel, **Ending soon** |

E's start is now − 5 days (no end), so it has no **New** badge. If the staff form refuses a past
start for E or G, set it with a guarded staging script and record that here.

**F and G must be inactive before any checkout step (SC-4, R25).** They are store-wide and coded,
so checkout auto-apply would otherwise pick one of them once A is made inactive.

Accounts:

- **N**: a signed-in customer with no order outside `PENDING_PAYMENT`/`CANCELLED`. A fresh
  registration is fine.
- **R**: a signed-in customer with at least one confirmed order.

Record which emails were used, never their passwords.

**Fresh session.** Every "new session" step uses a new incognito or InPrivate window, closed
before the next step that needs a new session.

## Validation Steps

| Req | Testing Area | How to verify |
| --- | --- | --- |
| R1 | Unit, System | 1. `npx vitest run tests/promotion-placement.test.ts` exits 0. Open the test and confirm every R1 bullet is asserted: each issue alone, the order when several apply, 72 h vs 72 h + 1 ms, a code ending exactly at the deal's end, and one qualifying fixture per target.<br>2. Browser, with the test data: A–D and G are in the panel, G with an "Ending soon" badge; E and F are in the carousel (R7 step 3). |
| R2 | Unit | `npx vitest run tests/promotion-eligibility.test.ts` exits 0. Confirm cases for unknown status with each of the 4 segments (only `ALL` true), and a non-`WEBSITE` row that is false for every status. |
| R3 | Unit, Integration | 1. `npx vitest run tests/repository-purity.test.ts tests/repository-client-injection.test.ts` exits 0, and `git diff origin/staging -- tests/repository-purity.test.ts tests/repository-client-injection.test.ts` prints nothing.<br>2. Read `lib/repositories/customer-status.ts`: every query is a read with `vendorId` in its `where`, and the excluded statuses are exactly `PENDING_PAYMENT` and `CANCELLED`.<br>3. In staging, R25 step 3 (account N) and step 4 (account R) exercise both outcomes against the real database. |
| R4 | Unit | `npx vitest run tests/customer-status-service.test.ts` exits 0. Confirm it asserts no repository or Prisma call for `userId = null`, and `{ known: false }` when the repository throws. |
| R5 | Unit | `npx vitest run tests/promotion-eligibility.test.ts` exits 0. Confirm a fixture where a priority-1 `NEW_CUSTOMER` row outranks a priority-9 `ALL` row for a known new customer, a fixture where basket relevance beats priority, and one asserting at most 4 results. |
| R6 | Unit | `npx vitest run tests/promotion-fingerprint.test.ts` exits 0. Confirm one case per material field (10 inputs) and one per non-material field (7 inputs). |
| R7 | Unit, Integration | 1. `npx vitest run tests/promotion-eligibility.test.ts tests/landing-promotion-cache.test.ts` exits 0, including the `selectCarouselPromotions` cases and the nested `discountCode.endsAt` revival.<br>2. `git diff origin/staging -- lib/promotions-service.ts` prints nothing. `git diff origin/staging -- lib/landing-promotion-cache.ts` changes only `-v1` to `-v2`.<br>3. Browser, signed out, Aheed home page with test data active: the carousel includes E and F, and none of A, B, C, D or G. F's slide has a "New" badge and E's does not. |
| R8 | Unit, Integration | 1. `npx vitest run tests/promotion-widget-route.test.ts` exits 0, including the GMT and BST `endsLabel` cases and the unusable-code cases (inactive, not started, ended, no redemptions left).<br>2. Browser, signed out: open `/api/promotions/widget`. Status 200, `Cache-Control` is `private, no-cache, no-store, must-revalidate`, the body has at most 4 promotions, and each has exactly the R8 fields. `endsLabel` matches A's and D's end times in UK time.<br>3. With test data active, the guest list contains D, G and A (in that order), G with `kind` `"ending-soon"` and the others `"flash"`, and none of B, C, E or F.<br>4. In staff, make A's **code** inactive (not the promotion): A disappears from the guest list. Make the code active again: A returns. |
| R9 | Unit, System | 1. Unit tests for below, equal to and above the minimum pass (in the R8 or eligibility test file).<br>2. Browser as account N with a basket under £20: the B card shows "Add £X more to use this deal" with the correct X. After adding items to pass £20 and reloading the endpoint, `addMoreLabel` is `null`. |
| R10 | Unit | `npx vitest run tests/promotion-widget-routes.test.ts` exits 0 and covers every path listed in R10, for both `isWidgetRoute` and `isAutoExpandRoute`. |
| R11 | Unit, System | 1. `git grep -n "<PromotionWidget" -- app components` shows exactly one hit, in `components/layout/StorefrontChrome.tsx`.<br>2. Browser: view-source of `/` contains no widget markup (search for `Flash deals` and `Flash Deals`). The Network panel shows one request to `/api/promotions/widget` after load.<br>3. On `/cart`, `/checkout` (with a basket) and `/login`, no tab is present. |
| R12 | Unit, Security | 1. `npx vitest run tests/promotion-widget-session.test.ts tests/storage-keys.test.ts` exits 0.<br>2. Run the R12 `git grep` and confirm the hits are exactly the four files listed.<br>3. Browser DevTools → Application → Cookies, after auto-expansion: `store_promo_widget` shows Expires "Session", `Secure` ticked, `SameSite` Lax, and a value with no email, name or user id. |
| R13 | System | Browser, fresh session, guest:<br>1. On the expanded D card, select "Hide this deal". D disappears and A shows. Navigate to `/categories`: D is still gone.<br>2. In staff, change D's headline. Reload a shop page in the **same** session: D is back.<br>3. In staff, change only D's priority. Hide D again, then reload: D stays hidden.<br>4. Hide every remaining card: no tab renders. |
| R14 | System | 1. Fresh session, guest, cookie banner showing on `/`: the widget does not expand while the banner shows. Choose "Essential Only": the widget expands with D at once, and focus is not moved into it (`document.activeElement` is unchanged).<br>2. Close it, then navigate to 2 more shop pages, reload, and open `/` in a new tab of the same window: it never expands by itself.<br>3. Close the window and open a new fresh session on a **product** page: the tab shows but the panel does **not** open by itself. Then open `/categories` in the same session: it opens there by itself.<br>4. Repeat step 1's expansion check at viewports 375 × 667, 768 × 1024 and 1024 × 768 (tablet) and 1440 × 900. |
| R15 | Accessibility, System | Keyboard only:<br>1. Tab to the tab button. Its accessible name is "Flash deals (N)", with `aria-expanded="false"` and `aria-controls` naming the panel. Its text reads "Flash Deals" vertically, with a left-pointing chevron. Enter opens the panel: `aria-expanded` becomes `"true"`, the chevron points right, and focus lands on the panel's heading.<br>2. Esc closes it and focus returns to the tab button.<br>3. Open it, Tab back to the tab button and press Enter: the panel closes and focus stays on the tab.<br>4. Open it, go to deal 2, close it with "Close flash deals", and reopen: deal 2 shows.<br>5. Scroll the page by 1000 px with the panel closed: the tab has not moved (R18 check). |
| R16 | Accessibility | Browser accessibility tree (DevTools) or a screen reader:<br>1. The panel is `role=dialog`, `aria-modal=false`, named by the headline, and shows the label "Flash Deals".<br>2. Tab moves past the panel's last control out into the page, so there is no trap.<br>3. "Deal 2 of 4" is announced on Next.<br>4. On the first deal "Previous deal" is disabled, and on the last "Next deal" is disabled.<br>5. With only 1 eligible deal, no indicator and no arrows render.<br>6. No text overlaps the picture.<br>7. Each deal shows its `endsLabel`, and nothing in the panel counts down. |
| R17 | Unit, System | 1. `npx vitest run tests/swipe.test.ts` exits 0.<br>2. DevTools device mode at 375 × 667 with touch emulation: a left drag moves to the next offer, a right drag to the previous one, and a vertical drag over the panel does not change the offer. |
| R18 | System | At each viewport, 375 × 667, 768 × 1024, 1024 × 768, 1280 × 800 and 1440 × 900:<br>1. Collapsed, run `const t=document.querySelector('[aria-controls][aria-expanded]').getBoundingClientRect(); [t.left>=0,t.right<=innerWidth,Math.abs((t.top+t.bottom)/2-innerHeight/2)<=2]`, then `scrollBy(0,1000)` and run it again. Every value is `true` both times.<br>2. Expanded, run `const p=document.querySelector('[role=dialog][aria-modal=false]').getBoundingClientRect(),h=document.querySelector('header').getBoundingClientRect(),b=[...document.querySelectorAll('header button')].find(e=>/basket\|cart/i.test(e.getAttribute('aria-label')\|\|'')&&getComputedStyle(e).position==='fixed'),bb=b?.getBoundingClientRect(); [p.left>=0,p.right<=innerWidth,p.bottom<=innerHeight,p.top>=h.bottom+8,!bb\|\|bb.width===0\|\|p.bottom<=bb.top-8,document.documentElement.scrollWidth<=innerWidth]`. Every value is `true`.<br>3. Confirm the R18 table: panel width 400 / 560 / 400 and the mobile width (`min(88vw − 32px, 360px)`); picture above the text except in tablet landscape; the tab visibly 32 px wide below 768 px and 44 px otherwise.<br>4. Every widget control's hit area is at least 44 × 44 px. For the phone tab, use `document.elementFromPoint` 6 px left of its visible left edge: it still hits the tab. |
| R19 | System | 1. With the panel expanded, `FloatingContact`'s toggle is not visible at every viewport, and at 375 × 667 the rewards launcher is not visible either. Both return after closing.<br>2. With the panel expanded on a product page, add to basket: the basket message renders above the panel.<br>3. Open the cart drawer: it covers the panel (the point at the panel's top centre hit-tests to the drawer). At 375 × 667 with the panel open, the floating basket button's centre hit-tests to the button.<br>4. Collapsed, at each R18 viewport, the tab's `getBoundingClientRect()` box intersects none of: the contact toggle, the floating basket button, the rewards launcher, and (in a new session, before answering) the cookie banner.<br>5. Open the contact menu: `<html>` carries `data-contact-open` and the Flash Deals tab has zero size (`getBoundingClientRect().width === 0`). Close the menu: the attribute is gone and the tab is back. |
| R20 | Unit, Accessibility | 1. `git diff origin/staging --name-only \| xargs grep -l "transition-all"` prints nothing.<br>2. `npx vitest run tests/icon-imports.test.ts` exits 0.<br>3. If the registry changed, `npm run icons:build` leaves `git status` clean.<br>4. With motion allowed, open the panel and read `getComputedStyle(panel).transitionProperty` and `transitionDuration` (and the same for the tab): the property is `transform` (or includes only `transform` and `opacity`), the duration is 0.25–0.35 s, and the timing function is an ease-out curve. Paging fades the content over at most 0.2 s. Hovering the collapsed tab moves it at most 4 px left.<br>5. With DevTools "Emulate prefers-reduced-motion: reduce", opening, closing and paging the panel shows no animation.<br>6. `git grep -n -i "aheed\|srimart\|grocer" -- components/promotions` prints nothing. |
| R21 | Unit | `npx vitest run tests/promotions-checkout.test.ts` exits 0. In `git diff origin/staging -- tests/promotions-checkout.test.ts`, existing cases change only by the status argument and the `channel`/`audienceSegment` fixture fields, and each new R21 case is present. |
| R22 | Regression | 1. Run the R22 `git diff --stat` command: it prints nothing.<br>2. `git diff origin/staging --stat -- tests/discounts.test.ts tests/discounts-preview.test.ts tests/discounts-repository.test.ts tests/checkout-code-apply.test.tsx tests/checkout-prefilled-code.test.tsx tests/discount-code-throttle.test.ts` prints nothing.<br>3. `npx vitest run` on those files exits 0.<br>4. The R25 step 5 rows pass. |
| R23 | Unit, Security | 1. `npx vitest run tests/privacy-cookies-section.test.tsx` exits 0.<br>2. Browser `/privacy#cookies` shows `store_promo_widget` with the R23 wording (the Flash Deals panel, session only, deleted when the browser closes, no personal information). |
| R24 | Docs | 1. Read the diffs against each R24 point. In the staff guide, the "Flash Deals and UK consumer law" sub-section covers the R1 test, the placement line, the legal basis with working links to the DMCC Act Schedule 20 paragraph 7, CMA207 and the urgency-claims guidance, the five things staff must not do, and the not-legal-advice line.<br>2. `npm run kms:check-generated` exits 0. Then run `npm run kms:assemble:internal` and the Next build in `kms/site-internal`, both exiting 0. |
| R25 | Regression, System | On `aheed-staging.merqify.com` with Stripe test card `4242 4242 4242 4242`, test data active **except F and G**, a basket over £20 (so B's minimum is met) that does not contain D's product, and one row per case in a results table below (expected discount, actual discount, order total, order number):<br>1. Guest: the checkout banner says A (`VALALL`) was applied. Pay, and the order discount equals 10% of the subtotal.<br>2. Make A inactive. Guest: no promotion banner and the code box is empty. Type `VALNEW`: accepted, £2 off, as before this slice. Pay.<br>3. Account N, A still inactive: the banner shows B (`VALNEW`) applied. Pay.<br>4. Account R: B is not auto-applied, and C (`VALRET`) is. Pay.<br>5. In each of cases 1–4, before paying, clear the code and type `VALALL`, then an invalid `NOPE123`: `VALALL` is accepted with 10% and `NOPE123` refused with the same message as before.<br>Refund the test payments in Stripe test mode afterwards. |
| R25 (SriMart) | System | On `srimart-staging.merqify.com`, create one store-wide `ALL` Flash Deal (a code, with start and end 24 hours apart), then repeat R11 step 3, R14 step 1 and R18 at 375 × 667 and 1440 × 900. The widget uses SriMart's colours (brand tokens, not Aheed's). Set the promotion inactive afterwards. |
| R26 | Docs | `git diff origin/staging -- CHANGELOG.md` shows an entry for #1872/#1876. |
| R27 | Gates | `npm run lint`, `npm run typecheck`, `npx vitest run --maxWorkers=4`, `npm run format:check` and `npm run build` all exit 0 locally, and the PR's CI run is green. |
| R28 | Unit, System | 1. `git grep -n "thin-scrollbar" -- app components lib` lists only `app/globals.css` and `components/promotions/PromotionWidget.tsx`.<br>2. Read the class in `app/globals.css`: `scrollbar-width: thin`, a token-based `scrollbar-color`, and `::-webkit-scrollbar` at most 6 px wide with a rounded thumb.<br>3. Browser at 1280 × 551 with a deal tall enough to scroll: the panel's scrollbar is thin; other scrolling areas on the page are unchanged. |
| R29 | Unit, System | 1. `npx vitest run tests/promotion-placement.test.ts` exits 0, including the check that the reason map covers every issue.<br>2. `npx vitest run tests/staff-nav-parity.test.ts tests/page-container.test.ts` exits 0, and `git diff origin/staging -- "app/(admin)/staff/promotions/page.tsx"` leaves its `requireVendorRole` call and refusal branch unchanged.<br>3. Browser as staff with the test data: A–D read "Flash Deal", G reads "Flash Deals panel · Ending soon", E reads "Carousel · no discount code", and F reads "Carousel · runs longer than 72 hours; moves to Flash Deals as Ending soon on" followed by F's end minus 72 hours in UK time. |
| R30 | Unit, System | 1. `npx vitest run tests/promotion-placement.test.ts` and the `PromotionHero` test exit 0, covering the R30 cases.<br>2. Read `components/layout/PromotionHero.tsx`: it reads no clock for the badge and uses only the ids passed in.<br>3. Browser: R7 step 3's badges. |

## Staging checks

For a person who knows the shop, on `aheed-staging.merqify.com`, before the release reaches
production. Use promotions A–E and accounts N and R from the test data above. Passwords and the
staging test card come from the owner; none is written here. Every "new browser session" means a
new private (incognito or InPrivate) window.

### SC-1: the Flash Deals panel opens once per browser session

- **Covers:** #1872
- **Prerequisites:** promotions A–E active.
- **Automated tests:** `tests/promotion-widget-session.test.ts`, `tests/promotion-eligibility.test.ts`

1. In a new browser session, open https://aheed-staging.merqify.com/.
   *Expected:* the cookie banner shows at the bottom and no Flash Deals panel yet. **Fail** if the panel
   covers the banner.
2. Choose **Essential Only**.
   *Expected:* the **Flash Deals** panel slides out from the right edge by itself. It shows D
   first (highest priority) with its end time, and "Deal 1 of 3" (D, G and A; B and C are only
   for signed-in customers). E and F are not in it.
3. Choose **Close flash deals**, then open a department page and a product page.
   *Expected:* only the vertical **Flash Deals** tab shows, in the middle of the right edge, and
   it stays there as you scroll. The panel does not open by itself again.
4. Press the **Flash Deals** tab, choose **Hide this deal** on D, then reload the page.
   *Expected:* D does not come back, and the tab counts two deals. **Fail** if D reappears.
5. Close the private window, open a new one on the home page and answer the cookie banner.
   *Expected:* the panel opens by itself again, and D is back.

### SC-2: where the panel appears, and what left the carousel

- **Covers:** #1872
- **Automated tests:** `tests/promotion-widget-routes.test.ts`, `tests/promotion-placement.test.ts`

1. With the tab showing, open the basket, checkout, account and sign-in pages.
   *Expected:* no tab and no panel on any of them.
2. Look at the home-page carousel.
   *Expected:* E (no code) and F (seven days long) are in the carousel, F with a **New** badge
   and E without; A, B, C, D and G are not.
3. Open the Flash Deals panel and step to G.
   *Expected:* G shows an **Ending soon** badge and its end time, about two days away.
4. As staff, open `/staff/promotions`.
   *Expected:*
   - A–D read "Flash Deal", and G reads "Flash Deals panel · Ending soon";
   - E reads "Carousel · no discount code";
   - F reads "Carousel · runs longer than 72 hours; moves to Flash Deals as Ending soon on"
     followed by a date four days from now.

### SC-3: phone and tablet

- **Covers:** #1872
- **Prerequisites:** a phone, or a browser's device mode at 375 × 667, 768 × 1024 and 1024 × 768.

1. On a phone, in a new browser session, open the home page and answer the cookie banner.
   *Expected:* the panel slides in from the right edge, most of the screen wide, with the slim
   tab attached to its left edge. The header and the basket button stay visible and usable.
2. Swipe sideways on the panel.
   *Expected:* it moves to the next deal and shows "Deal 2 of 3". Scrolling up and down never
   changes the deal.
3. Close it and tap the slim tab.
   *Expected:* the panel opens; the tab is easy to hit despite being narrow.
4. On a tablet held upright, then sideways.
   *Expected:* upright, a right-edge panel with the picture above the text; sideways, a wider
   panel with the picture beside the text. Nothing runs off the screen.

### SC-4: customer type decides who sees what, and what checkout fills in

- **Covers:** #1872, #1876
- **Prerequisites:** accounts N (no completed order) and R (at least one order); a basket over £20
  that does not contain D's product; **F and G inactive**.
- **Automated tests:** `tests/promotions-checkout.test.ts`, `tests/customer-status-service.test.ts`

1. As a guest, go to checkout.
   *Expected:* `VALALL` is filled in and the total includes 10% off.
2. Make A inactive. As a guest, go to checkout again.
   *Expected:* no code is filled in. Typing `VALNEW` and pressing **Apply** gives £2 off, exactly as
   before this release.
3. With A still inactive, sign in as N, open the Flash Deals panel, then go to checkout.
   *Expected:* B is the first offer in the panel, and `VALNEW` is filled in at checkout.
4. Sign in as R instead.
   *Expected:* the panel shows C and not B; at checkout `VALRET` is filled in, not `VALNEW`.
5. In each of steps 1–4, clear the code and type `VALALL`, then `NOPE123`.
   *Expected:* `VALALL` gives 10% off and `NOPE123` is refused with the same message as before.
   Pay one order with the test card and check that the charged total matches the checkout total.

### SC-5: the privacy page and the second store

- **Covers:** #1872

1. Open https://aheed-staging.merqify.com/privacy#cookies.
   *Expected:* `store_promo_widget` is listed for the Flash Deals panel, kept for this browser
   session only, deleted when the browser closes, and holding no personal information.
2. On https://srimart-staging.merqify.com/ with one store-wide "All Customers" Flash Deal active
   (a code, and start and end 24 hours apart), in a new browser session.
   *Expected:* the panel behaves as in SC-1, in SriMart's colours, with no Aheed name or grocery
   wording.

When finished, set every test promotion **inactive**.

## Results

### Run 4: 20 Dec 2026, fix `ab0a2e59` on spec `19a8583e`: PASS locally, R25 pending

Same conditions as run 3, rerun from the top: **not independent** (same session, Opus 5.5), preview
on the dev database with A–G active and then set inactive ("deactivated 7 6"), and Chrome fixed at
1280 × 551.

| Req | Result | Evidence |
| --- | --- | --- |
| Pre-flight | Pass | Lint, typecheck, and the full suite (560 files, 7,902 tests, 1 skipped, including the new `floating-contact-open-attribute` test) pass. The build plus the iOS 15.4 check (194 files) passes. `format:check` flags only the untracked scratch scripts (since deleted). |
| R1, R5–R8, R10, R11, R30 | Pass | **Endpoint:** guest list D, G (`ending-soon`), A; 200 with the exact `Cache-Control`. **Server HTML:** no panel markup; carousel E and F, with "New" on F only. **Pages:** no tab on `/cart` or `/login` (run 3 also covered `/checkout`). |
| R14 | Pass at 1280 px | Waits for the cookie banner, then opens on "Essential Only" without moving focus. **New session on a product page:** tab only, and the session flag stays unset. An in-app move to `/categories` then opens it by itself, focus unmoved. |
| **R15** | **Pass** | **Opening with Enter:** focus moves to the heading ("[VAL1872] D product 20%"), now fixed. **Closing with Enter:** focus stays on the tab, and the panel is `visibility: hidden` after the slide-out. **Esc:** from inside, closes the panel and returns focus to the tab. |
| R18 | Pass at 1280 × 551 only | All six expanded checks are true. The collapsed-tab checks are as in run 3. Phone and tablet sizes were not checked in a browser. |
| **R19** | **Pass at 1280 px** | **Drawer:** the open cart drawer covers the panel at all three hit-test points. **Step 5 (contact menu):** opening it sets `data-contact-open` and the tab's width becomes 0; closing it removes the attribute and the tab is back at 44 px. **Step 4:** as in run 3. |
| R9, R12, R13, R16, R17, R20–R24, R28, R29 | As run 3 | Neither fix touched these paths (one class string in `PromotionWidget.tsx`, and one effect in `FloatingContact.tsx`). Their tests pass in the full suite. The spec notes for R12 and R20 still apply. |
| R25 | Unverified | Staging only, after the merge. |
| R26, R27 | Pass locally | CHANGELOG updated for the fix. CI pending on the PR. |

**Still open before production:**
- R25 on staging (the test-card matrix and SriMart);
- phone and tablet sizes (SC-3), on a real device or in device mode;
- R9's account-N step;
- the staff page in a signed-in browser (R29 step 3);
- the owner's cookie-classification sign-off.

### Run 3: 20 Dec 2026, Flash Deals build `ff6ab97e` on spec `3d63cd80`: FAIL (R15), and a spec gap (R19)

**Not independent:** the same session that wrote the amendment and the build, on Opus 5.5, with no
Clear (owner's choice). Preview at `http://127.0.0.1:8787` on the **dev** database, with test
promotions A–G seeded by a guarded scratch script and then set inactive. Chrome's viewport is fixed
at 1280 × 551.

| Req | Result | Evidence |
| --- | --- | --- |
| Pre-flight | Pass | Lint, typecheck and the full suite (559 files, 7,901 tests, 1 skipped) pass; build plus iOS 15.4 check (194 files) passes; docs site 446/446. `format:check` flags only the untracked scratch script. |
| R1, R5, R6, R7, R8 | Pass | **Unit:** tests pass. **Endpoint (guest):** 200, exact `Cache-Control`, 12 fields each; D, G, A in priority order, with G `ending-soon` and the others `flash`; end times in UK time. With A's **code** off, A drops out; with it back on, A returns. **Server HTML:** the carousel holds E and F only. **Diffs:** `lib/promotions-service.ts` unchanged; the cache diff is only `-v1` → `-v2`. |
| R9 | Partly unverified | Unit tests pass. The account-N browser step was not run (no such account on dev). |
| R10, R11 | Pass | Route tests pass. One `<PromotionWidget` mount. The server HTML of `/` has no panel markup. No tab on `/cart`, `/checkout` (guest with a basket) or `/login`. |
| R12 | Pass, with a spec note | The cookie is a session cookie, and the privacy entry renders it by name. The R12 `git grep` now lists 3 of the 4 named files plus generated `docs.ts` prose. `PromotionWidget.tsx` only ever named the cookie in a comment, which the rewrite removed. No other file uses the cookie. |
| R13 | Pass | Hiding D removes it, and the tab counts 2 after a reload. A priority-only edit leaves D hidden; a description edit brings it back. |
| R14 | Pass at 1280 px | **Auto-open:** waits for the cookie banner, then opens on "Essential Only" without moving focus (`activeElement` stays `BODY`). **New session on a product page:** tab only, and the session flag stays unset. An in-app move to `/categories` then opens it by itself, without moving focus. |
| **R15** | **Fail** | **Fail:** opening from the tab with **Enter** leaves focus on the tab instead of moving it to the heading. **Pass:** the name is "Flash deals (3)", with `aria-expanded` and `aria-controls`; closing with Enter keeps focus on the tab; Esc from inside returns focus to the tab; reopening shows deal 2. **Likely cause:** the panel's `transition-[visibility]` also runs on opening, so the heading is still `visibility: hidden` when focus moves. |
| R16 | Pass | `role=dialog`, `aria-modal=false`, named by the headline; the "Flash Deals" label shows. Tab moves out of the panel to the next page control, so there is no trap. "Deal 2 of 3" is announced. G shows an "Ending soon" badge and every deal shows its end time, with no countdown. |
| R17 | Pass (unit) | Swipe tests pass. The touch drag was not repeated in the browser (unchanged code). |
| R18 | Pass at 1280 × 551 only | **Collapsed:** the tab is 44 × 196 and centred within 0.5 px, before and after scrolling 1000 px. **Expanded:** all six checks are true (panel 400 × 296, top 9 px below the header, bottom clear of the basket button, no horizontal scroll). **Controls:** every one is at least 44 × 44. **Compiled CSS:** has the mobile width `min(88vw - 2rem, 360px)`, the 32 px tab with a 12 px `::before` hit area, and tablet landscape 560 px. **Not checked in a browser:** phone and tablet sizes (viewport fixed). |
| **R19** | **Pass as written; spec gap found** | **Pass:** the open cart drawer covers the panel at all three hit-test points. The collapsed tab does not intersect the contact toggle, the basket button or the rewards launcher. **Gap:** when the contact **menu** is open, its buttons sit over the tab's left 12 px. R19 did not cover the open menu. The owner chose to hide the tab while the menu is open (spec amended in `19a8583e`). |
| R20 | Pass, with a spec note | **Motion:** in the compiled CSS, every widget motion class sits inside `@media (prefers-reduced-motion: no-preference)`. The strip transitions `transform, translate, scale, rotate` at 0.3 s on `cubic-bezier(0, 0, 0.2, 1)` (ease-out), and the deal fade is 0.2 s. Reduced motion was not emulated in the browser. **Step 1 as written lists files** because `components/layout/PromotionHero.tsx`, changed for R30, already had the carousel dots' `transition-all` (#1877, excluded from this slice). No added line in `app`, `components` or `lib` contains it, apart from generated docs prose. No vendor words, and the icon registry is unchanged. |
| R21, R22 | Pass | Manual-code diffs are empty. The checkout test changes only its helper. A guest checkout on dev auto-applied `VALPROD`, because the dev basket held D's product and product matching comes first, as before this slice. |
| R23 | Pass | The privacy entry reads "…the Flash Deals panel has opened and which deals you hid…". |
| R24 | Pass | Docs read against R24, including the UK-law sub-section with its three links and the five don'ts. `kms:check-generated` passes, and the docs site builds. |
| R25 | Unverified | Staging only, after the merge. |
| R26, R27 | Pass locally | CHANGELOG entry present; gates as in the pre-flight row. CI pending. |
| R28 | Pass | `thin-scrollbar` appears only in `app/globals.css` and `PromotionWidget.tsx` (plus generated docs prose). The panel's scroller computes `scrollbar-width: thin`, and the scrollbar shows thin in the screenshot. |
| R29 | Pass (data), browser unverified | `placementSummary` over the real dev rows, through `listPromotionsForAdmin`: A–D "Flash Deal"; G "Flash Deals panel · Ending soon"; E "Carousel · no discount code"; F "…moves to Flash Deals as Ending soon on Thu 24 Dec, 4:11 pm", which is F's end minus 72 h. The signed-in staff page itself was not opened. |
| R30 | Pass | Tests pass. In the server HTML, F's slide has "New" and E's (started 5 days ago) does not. |

**Observation, outside this slice:** a deal's button falls back to `/categories` when staff set no
link, even for a product deal (`lib/promotion-cta.ts`, #1517; the carousel does the same). Staff can
set a link per promotion. A product-page default is a `/propose` candidate.

### Staging — 2026-12-20, PR #1885 (squash `e87563ed`)

- CI on the PR: `quality / quality`, `quality / kms` and `docs-gates` passed, which closes R27's
  "CI pending".
- `deploy-staging` run `50633854625` succeeded. `/api/health` on `aheed-staging` and
  `srimart-staging`: `commit` `e87563e`, `db.ok` true, `reference.reachable` true, two sources.
- `GET /api/promotions/widget` on both hosts returned `200` with
  `private, no-cache, no-store, must-revalidate` and `{"promotions":[]}`, because no store-wide
  promotion is active on staging. The staging home page HTML (195 KB) has no `Show offers`.
- **Not yet run:** SC-1 to SC-5, R25 (test-card matrix and SriMart), R9's account-N step, and the
  phone and tablet sizes. The owner is running them. Record their results here.

### Run 2 — 2026-12-20, fix `93b1051d` on spec `71c6747b`: PASS locally, R25 pending

Same conditions as run 1: **not independent** (same context, Opus 5.5, no Clear), preview on the
dev database with A–E reseeded and then set inactive, and a Chrome viewport fixed at 1280 × 551. Run
from the top.

| Req | Result | Evidence |
| --- | --- | --- |
| R1–R6, R10 | Pass | Tests pass, including `isAutoExpandRoute` (39 route tests); purity tests unchanged; repository reads unchanged. |
| R7, R8, R11 | Pass | Cache and service diff empty; guest endpoint 200, exact header, 10 fields, D then A; SSR `/` shows only E and no widget markup; one mount; no tab or panel on `/cart` (live DOM) or in the SSR of `/checkout`, `/login`, `/privacy`. |
| R9 | Partly unverified | Unit tests pass; the account-N browser step was not run. |
| R12 | Pass (spec note as run 1) | Cookie has no expiry, Secure, SameSite Lax, path `/`, value `1.1[.<uuid>~<hex>]…`. |
| R13 | Pass | Hide; headline edit brings it back; priority-only edit does not; hiding all removes the tab and clears `data-offers-open`. |
| R14 | Pass at 1280 px | Waits for the banner, opens on the answer at `z-30` without moving focus. **Amended step 3:** a new session on a product page shows only the tab and leaves the flag unset; following a link to `/categories` then opens it by itself, without moving focus. A new session on `/bundles` shows only the tab. A new tab in the same session does not reopen it. |
| R15, R16, R17 | Pass | As run 1: names, focus in and back, Esc, offer 2 on reopen, dialog semantics, no trap (real Tab leaves the panel), disabled ends, single-offer case, no text over the picture, swipe classification, `touch-action: pan-y`. |
| R18 | Pass at 1280 × 551 only | Five checks true, 400 px, picture above, no control under 44 px. Compiled CSS as run 1. Mobile and tablet unverified in a browser. |
| **R19** | **Pass at 1280 px** | Widget `z-30`. With the panel open, the cart drawer covers it at all three hit-test points (screenshot), and the basket button hit-tests to itself. Contact toggle hidden while open; tab and toggle do not intersect. The 375 × 667 basket-button check is unverified (viewport) but follows from the same stacking order: the button sits in the header's `z-40` context above `z-30`. |
| R20 | Pass (spec note as run 1) | No code file contains `transition-all`; no vendor words; icon registry unchanged. |
| R21, R22 | Pass (staging part pending) | Tests and diffs as run 1; guest checkout on dev shows "VALALL automatically applied". |
| R23 | Pass | Privacy entry wording present. |
| **R24** | **Pass** | `kms:check-generated` and `kms:assemble:internal` pass; the `kms/site-internal` build compiles and generates 446/446 pages. |
| R25 | Unverified | Staging only, after the `staging` merge. |
| R26 | Pass | CHANGELOG entry present and updated for the fix. |
| R27 | Pass locally | lint, typecheck, 558 test files (7869 tests), build and the iOS 15.4 check pass. `format:check` flagged only the untracked scratch scripts used for this run (since deleted). CI pending. |

**Still open before production:** R25 on staging (test-card matrix and SriMart), the R14, R17, R18
and R19 checks at phone and tablet sizes (SC-3, on a real device or device mode), R9's account-N
step, and the owner's cookie-classification sign-off.

### Run 1 — 2026-12-20, build `7d190579`: FAIL

**Not independent.** Run in the same context that built the slice, on Opus 5.5, without a Clear
(owner rule for context under about 60%). Browser checks ran under `npm run preview` against the
**dev** database (`ep-withered-wildflower`) with test promotions A–E seeded there, then set
inactive. Chrome's viewport on this machine is fixed at 1280 × 551 (1280 × 495 in a second tab), and
the site sends `X-Frame-Options: DENY`, so the other R18 viewports could not be reached.

| Req | Result | Evidence |
| --- | --- | --- |
| R1, R2, R4, R5, R6, R10 | Pass | Tests pass; cases read against each requirement. |
| R3 | Pass (staging part pending) | Purity tests pass, unchanged; every query is a read with `vendorId`; statuses exactly `PENDING_PAYMENT`, `CANCELLED`. Step 3 needs R25. |
| R7 | Pass | Tests pass; cache and service diff empty; guest home HTML shows E only, none of A–D. |
| R8 | Pass | Tests pass; preview: 200, exact header, exact 10 fields, guest list D then A, no B or C. |
| R9 | Partly unverified | Unit tests pass. Browser step as account N not run (no N account on dev). |
| R11 | Pass | One mount in `StorefrontChrome`; no widget markup in SSR `/`; no tab or panel on `/cart`, `/checkout`, `/login`. |
| R12 | Pass (see spec note) | Tests pass. Cookie: session, Secure, SameSite Lax, path `/`, value only promotion ids and fingerprints. The grep also lists the generated `app/(admin)/staff/runbook/docs.ts` (spec prose). |
| R13 | Pass | Hide removes it and survives navigation; headline edit brings it back; priority-only edit does not; hiding all removes the tab. |
| R14 | Pass at 1280 px only | Waits for the banner; opens on "Essential Only" without moving focus; never again after close, navigation, reload or a new tab; opens on a product page in a new session. Other viewports unverified. |
| R15 | Pass | Tab named "Show offers (2)"; opening focuses the heading; Esc and Close return focus to the tab; reopening shows offer 2. |
| R16 | Pass | `role=dialog`, `aria-modal=false`, named by headline; real Tab leaves the panel; arrows disable at the ends; no indicator or arrows with one offer; no text over the picture. `aria-live` present; screen-reader speech not checked. |
| R17 | Pass (synthetic) | Tests pass; pointer events: sideways drags page, vertical and mostly-vertical do not; `touch-action: pan-y`. Real touch unverified. |
| R18 | Pass at 1280 × 551 only | All five checks true, 400 px, picture above, every control ≥ 44 px. Compiled CSS has the tablet rules under `(min-width:48rem)`, `not (min-width:80rem)`, `(orientation:landscape)`. Mobile and tablet unverified in a browser. |
| **R19** | **FAIL** | Contact toggle hidden while open; tab and contact toggle do not intersect; basket message z-60 above the panel. **The panel paints over the open cart drawer** (screenshot): the drawer and the floating basket button render inside the sticky `<header>` (`z-40` stacking context), and the widget's `z-40` comes later in the DOM. On a phone the full-width sheet therefore also covers the basket button. |
| R20 | Pass (see spec note) | No code file contains `transition-all`; icon test passes; registry unchanged; the only transition is `motion-safe:transition-colors`; no vendor or grocery words. Step 1's command also lists documentation files that mention the rule. |
| R21, R22 | Pass (staging part pending) | Tests pass; existing cases change only by the status argument; manual-code files and tests unchanged. Guest checkout on dev shows "Promotion applied … VALALL automatically applied" (no order placed). |
| R23 | Pass | Test passes; `/privacy#cookies` shows the R23 wording. |
| **R24** | **FAIL** | `kms:check-generated` and `kms:assemble:internal` pass; the `kms/site-internal` build fails on `promotions-corner-widget.mdx`: `plan.md` uses a bare `<https://…>` autolink, which MDX cannot parse. |
| R25 | Unverified | Staging only; needs the `staging` merge. |
| R26 | Pass | CHANGELOG entry present. |
| R27 | Pass locally | lint, typecheck, format, 558 test files, build and the iOS 15.4 check pass. CI not yet run. |

**Other findings (no requirement covers them):**

- At 1280 × 495 the desktop panel covers part of a product page's **Add to cart** button.
- On a short window the panel shows mostly the picture, and the text needs scrolling.

**Spec notes.** R12's grep and R20 step 1 also match spec prose that the generated runbook and the
slice's own docs carry. The intent holds: no code file matches.
