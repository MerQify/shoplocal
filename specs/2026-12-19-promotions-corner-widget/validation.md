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

**Test data (staging, Aheed).** Create these through `/staff/promotions`, all with channel
**Website Storefront**, and set every one **inactive** when validation ends:

| Name | Target | Code | Segment | Priority |
| --- | --- | --- | --- | --- |
| A | store-wide | code `VALALL` (10%, min £0) | All customers | 5 |
| B | store-wide | code `VALNEW` (£2 off, min £20) | New customers | 1 |
| C | store-wide | code `VALRET` (5%) | Returning customers | 2 |
| D | store-wide | none | All customers | 9 |
| E | one department | none | All customers | 3 |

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
| R1 | Unit | `npx vitest run tests/promotion-placement.test.ts` exits 0. Open the test and confirm all 7 target combinations from R1 are asserted. |
| R2 | Unit | `npx vitest run tests/promotion-eligibility.test.ts` exits 0. Confirm cases for unknown status with each of the 4 segments (only `ALL` true), and a non-`WEBSITE` row that is false for every status. |
| R3 | Unit, Integration | 1. `npx vitest run tests/repository-purity.test.ts tests/repository-client-injection.test.ts` exits 0, and `git diff origin/staging -- tests/repository-purity.test.ts tests/repository-client-injection.test.ts` prints nothing.<br>2. Read `lib/repositories/customer-status.ts`: every query is a read with `vendorId` in its `where`, and the excluded statuses are exactly `PENDING_PAYMENT` and `CANCELLED`.<br>3. In staging, R25 step 3 (account N) and step 4 (account R) exercise both outcomes against the real database. |
| R4 | Unit | `npx vitest run tests/customer-status-service.test.ts` exits 0. Confirm it asserts no repository or Prisma call for `userId = null`, and `{ known: false }` when the repository throws. |
| R5 | Unit | `npx vitest run tests/promotion-eligibility.test.ts` exits 0. Confirm a fixture where a priority-1 `NEW_CUSTOMER` row outranks a priority-9 `ALL` row for a known new customer, a fixture where basket relevance beats priority, and one asserting at most 4 results. |
| R6 | Unit | `npx vitest run tests/promotion-fingerprint.test.ts` exits 0. Confirm one case per material field (10 inputs) and one per non-material field (7 inputs). |
| R7 | Unit, Integration | 1. `npx vitest run tests/promotion-eligibility.test.ts` exits 0, including the `selectCarouselPromotions` cases.<br>2. `git diff origin/staging -- lib/landing-promotion-cache.ts lib/promotions-service.ts` prints nothing.<br>3. Browser, signed out, Aheed home page with test data active: the carousel's dots/slides include E, and none of A, B, C or D. |
| R8 | Unit, Integration | 1. `npx vitest run tests/promotion-widget-route.test.ts` exits 0.<br>2. Browser, signed out: open `/api/promotions/widget`. Status 200, `Cache-Control` is `private, no-cache, no-store, must-revalidate`, the body has at most 4 promotions, and each has exactly the R8 fields.<br>3. With test data active, the guest list contains D and A (in that order) and neither B nor C. |
| R9 | Unit, System | 1. Unit tests for below, equal to and above the minimum pass (in the R8 or eligibility test file).<br>2. Browser as account N with a basket under £20: the B card shows "Add £X more to use this offer" with the correct X. After adding items to pass £20 and reloading the endpoint, `addMoreLabel` is `null`. |
| R10 | Unit | `npx vitest run tests/promotion-widget-routes.test.ts` exits 0 and covers every path listed in R10, for both `isWidgetRoute` and `isAutoExpandRoute`. |
| R11 | Unit, System | 1. `git grep -n "<PromotionWidget" -- app components` shows exactly one hit, in `components/layout/StorefrontChrome.tsx`.<br>2. Browser: view-source of `/` contains no widget markup (search for `Show offers`). The Network panel shows one request to `/api/promotions/widget` after load.<br>3. On `/cart`, `/checkout` (with a basket) and `/login`, no tab is present. |
| R12 | Unit, Security | 1. `npx vitest run tests/promotion-widget-session.test.ts tests/storage-keys.test.ts` exits 0.<br>2. Run the R12 `git grep` and confirm the hits are exactly the four files listed.<br>3. Browser DevTools → Application → Cookies, after auto-expansion: `store_promo_widget` shows Expires "Session", `Secure` ticked, `SameSite` Lax, and a value with no email, name or user id. |
| R13 | System | Browser, fresh session, guest:<br>1. On the expanded D card, select "Hide this offer". D disappears and A shows. Navigate to `/categories`: D is still gone.<br>2. In staff, change D's headline. Reload a shop page in the **same** session: D is back.<br>3. In staff, change only D's priority. Hide D again, then reload: D stays hidden.<br>4. Hide every remaining card: no tab renders. |
| R14 | System | 1. Fresh session, guest, cookie banner showing on `/`: the widget does not expand while the banner shows. Choose "Essential Only": the widget expands with D at once, and focus is not moved into it (`document.activeElement` is unchanged).<br>2. Close it, then navigate to 2 more shop pages, reload, and open `/` in a new tab of the same window: it never expands by itself.<br>3. Close the window and open a new fresh session on a **product** page: the tab shows but the panel does **not** open by itself. Then open `/categories` in the same session: it opens there by itself.<br>4. Repeat step 1's expansion check at viewports 375 × 667, 768 × 1024 and 1024 × 768 (tablet) and 1440 × 900. |
| R15 | Accessibility | Keyboard only:<br>1. Tab to the tab button; its accessible name is "Show offers (N)". Enter opens the panel and focus lands on its heading.<br>2. Esc closes it and focus returns to the tab button.<br>3. Open it, go to offer 2, close it with "Close offers", and reopen: offer 2 shows. |
| R16 | Accessibility | Browser accessibility tree (DevTools) or a screen reader:<br>1. The panel is `role=dialog`, `aria-modal=false`, named by the headline.<br>2. Tab moves past the panel's last control out into the page, so there is no trap.<br>3. "Offer 2 of 4" is announced on Next.<br>4. On the first offer "Previous offer" is disabled, and on the last "Next offer" is disabled.<br>5. With only 1 eligible offer, no indicator and no arrows render.<br>6. No text overlaps the picture. |
| R17 | Unit, System | 1. `npx vitest run tests/swipe.test.ts` exits 0.<br>2. DevTools device mode at 375 × 667 with touch emulation: a left drag moves to the next offer, a right drag to the previous one, and a vertical drag over the panel does not change the offer. |
| R18 | System | At each viewport, 375 × 667, 768 × 1024, 1024 × 768, 1280 × 800 and 1440 × 900, with the panel expanded, run in the console:<br>`const p=document.querySelector('[role=dialog][aria-modal=false]').getBoundingClientRect(),h=document.querySelector('header').getBoundingClientRect(); [p.left>=0,p.right<=innerWidth,p.bottom<=innerHeight,p.top>=h.bottom,document.documentElement.scrollWidth<=innerWidth]`<br>Every value is `true`. Confirm the layout matches the R18 table: sheet / 400 stacked / 560 side-by-side / 400 stacked. Confirm every widget control is at least 44 × 44 px (`getBoundingClientRect` on each button). |
| R19 | System | 1. With the panel expanded, `FloatingContact`'s toggle is not visible at every viewport, and at 375 × 667 the rewards launcher is not visible either. Both return after closing.<br>2. With the panel expanded on a product page, add to basket: the basket message renders above the panel.<br>3. Open the cart drawer: it covers the panel (the point at the panel's top centre hit-tests to the drawer). At 375 × 667 with the sheet open, the floating basket button is on top of the sheet.<br>4. Collapsed, at each R18 viewport, the tab's and the contact toggle's `getBoundingClientRect()` boxes do not intersect. |
| R20 | Unit, Accessibility | 1. `git diff origin/staging --name-only \| xargs grep -l "transition-all"` prints nothing.<br>2. `npx vitest run tests/icon-imports.test.ts` exits 0.<br>3. If the registry changed, `npm run icons:build` leaves `git status` clean.<br>4. With DevTools "Emulate prefers-reduced-motion: reduce", opening and paging the panel shows no animation.<br>5. `git grep -n -i "aheed\|srimart\|grocer" -- components/promotions` prints nothing. |
| R21 | Unit | `npx vitest run tests/promotions-checkout.test.ts` exits 0. In `git diff origin/staging -- tests/promotions-checkout.test.ts`, existing cases change only by the status argument and the `channel`/`audienceSegment` fixture fields, and each new R21 case is present. |
| R22 | Regression | 1. Run the R22 `git diff --stat` command: it prints nothing.<br>2. `git diff origin/staging --stat -- tests/discounts.test.ts tests/discounts-preview.test.ts tests/discounts-repository.test.ts tests/checkout-code-apply.test.tsx tests/checkout-prefilled-code.test.tsx tests/discount-code-throttle.test.ts` prints nothing.<br>3. `npx vitest run` on those files exits 0.<br>4. The R25 step 5 rows pass. |
| R23 | Unit, Security | 1. `npx vitest run tests/privacy-cookies-section.test.tsx` exits 0.<br>2. Browser `/privacy#cookies` shows `store_promo_widget` with the R23 wording (session only, deleted when the browser closes, no personal information). |
| R24 | Docs | Read the three diffs against each R24 point. `npm run kms:check-generated` exits 0. Then run `npm run kms:assemble:internal` and the Next build in `kms/site-internal`, both exiting 0. |
| R25 | Regression, System | On `aheed-staging.merqify.com` with Stripe test card `4242 4242 4242 4242`, test data active, a basket over £20 (so B's minimum is met), and one row per case in a results table below (expected discount, actual discount, order total, order number):<br>1. Guest: the checkout banner says A (`VALALL`) was applied. Pay, and the order discount equals 10% of the subtotal.<br>2. Make A inactive. Guest: no promotion banner and the code box is empty. Type `VALNEW`: accepted, £2 off, as before this slice. Pay.<br>3. Account N, A still inactive: the banner shows B (`VALNEW`) applied. Pay.<br>4. Account R: B is not auto-applied, and C (`VALRET`) is. Pay.<br>5. In each of cases 1–4, before paying, clear the code and type `VALALL`, then an invalid `NOPE123`: `VALALL` is accepted with 10% and `NOPE123` refused with the same message as before.<br>Refund the test payments in Stripe test mode afterwards. |
| R25 (SriMart) | System | On `srimart-staging.merqify.com`, create one store-wide `ALL` promotion with no code, then repeat R11 step 3, R14 step 1 and R18 at 375 × 667 and 1440 × 900. The widget uses SriMart's colours (brand tokens, not Aheed's). Set the promotion inactive afterwards. |
| R26 | Docs | `git diff origin/staging -- CHANGELOG.md` shows an entry for #1872/#1876. |
| R27 | Gates | `npm run lint`, `npm run typecheck`, `npx vitest run --maxWorkers=4`, `npm run format:check` and `npm run build` all exit 0 locally, and the PR's CI run is green. |

## Staging checks

For a person who knows the shop, on `aheed-staging.merqify.com`, before the release reaches
production. Use promotions A–E and accounts N and R from the test data above. Passwords and the
staging test card come from the owner; none is written here. Every "new browser session" means a
new private (incognito or InPrivate) window.

### SC-1: the offers panel opens once per browser session

- **Covers:** #1872
- **Prerequisites:** promotions A–E active.
- **Automated tests:** `tests/promotion-widget-session.test.ts`, `tests/promotion-eligibility.test.ts`

1. In a new browser session, open https://aheed-staging.merqify.com/.
   *Expected:* the cookie banner shows at the bottom and no offers panel yet. **Fail** if the panel
   covers the banner.
2. Choose **Essential Only**.
   *Expected:* the **Offers** panel opens by itself at the bottom right, showing D first (highest
   priority) and "Offer 1 of 2" (A and D; B and C are only for signed-in customers).
3. Choose **Close offers**, then open a department page and a product page.
   *Expected:* only the **Offers** tab on the right edge shows; the panel does not open by itself
   again.
4. Press **Offers**, choose **Hide this offer** on D, then reload the page.
   *Expected:* D does not come back, and the tab counts one offer. **Fail** if D reappears.
5. Close the private window, open a new one on the home page and answer the cookie banner.
   *Expected:* the panel opens by itself again, and D is back.

### SC-2: where the panel appears, and what left the carousel

- **Covers:** #1872
- **Automated tests:** `tests/promotion-widget-routes.test.ts`, `tests/promotion-placement.test.ts`

1. With the tab showing, open the basket, checkout, account and sign-in pages.
   *Expected:* no tab and no panel on any of them.
2. Look at the home-page carousel.
   *Expected:* E (the department promotion) is in the carousel; A, B, C and D are not.

### SC-3: phone and tablet

- **Covers:** #1872
- **Prerequisites:** a phone, or a browser's device mode at 375 × 667, 768 × 1024 and 1024 × 768.

1. On a phone, in a new browser session, open the home page and answer the cookie banner.
   *Expected:* the panel opens as a sheet along the bottom, no taller than about two-thirds of the
   screen. The header and the basket button stay visible and usable.
2. Swipe sideways on the panel.
   *Expected:* it moves to the next offer and shows "Offer 2 of 2". Scrolling up and down never
   changes the offer.
3. On a tablet held upright, then sideways.
   *Expected:* upright, a corner panel with the picture above the text; sideways, a wider panel with
   the picture beside the text. Nothing runs off the screen.

### SC-4: customer type decides who sees what, and what checkout fills in

- **Covers:** #1872, #1876
- **Prerequisites:** accounts N (no completed order) and R (at least one order); a basket over £20.
- **Automated tests:** `tests/promotions-checkout.test.ts`, `tests/customer-status-service.test.ts`

1. As a guest, go to checkout.
   *Expected:* `VALALL` is filled in and the total includes 10% off.
2. Make A inactive. As a guest, go to checkout again.
   *Expected:* no code is filled in. Typing `VALNEW` and pressing **Apply** gives £2 off, exactly as
   before this release.
3. With A still inactive, sign in as N, open the offers panel, then go to checkout.
   *Expected:* B is the first offer in the panel, and `VALNEW` is filled in at checkout.
4. Sign in as R instead.
   *Expected:* the panel shows C and not B; at checkout `VALRET` is filled in, not `VALNEW`.
5. In each of steps 1–4, clear the code and type `VALALL`, then `NOPE123`.
   *Expected:* `VALALL` gives 10% off and `NOPE123` is refused with the same message as before.
   Pay one order with the test card and check that the charged total matches the checkout total.

### SC-5: the privacy page and the second store

- **Covers:** #1872

1. Open https://aheed-staging.merqify.com/privacy#cookies.
   *Expected:* `store_promo_widget` is listed as kept for this browser session only, deleted when
   the browser closes, and holding no personal information.
2. On https://srimart-staging.merqify.com/ with one store-wide "All Customers" promotion active, in
   a new browser session.
   *Expected:* the panel behaves as in SC-1, in SriMart's colours, with no Aheed name or grocery
   wording.

When finished, set every test promotion **inactive**.

## Results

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
