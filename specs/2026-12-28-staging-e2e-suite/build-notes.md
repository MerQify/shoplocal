# Staging regression suite: five Playwright journeys on the three staging hosts, gating promotion (build notes)

Written at the end of Build, before the Clear. The validating context is fresh and has only the
spec, the artifact and this file.

**Where it is.**
- Worktree `E:\GitRepositories\shoplocal-wt-440`, branch `feature/440-staging-e2e`.
- Branched from `docs/437-document`, so it carries `#437`'s two Document commits (`5a07b991`,
  `45ca4bf8`) for the next PR, as the carry-forward rule says.
- Spec commit `39941b61`, build commit `4c493868`.
- The worktree has its own `npm ci`, with no junction to the main checkout, plus its own
  `kms/site-internal/node_modules` install. Turbopack rejects a junctioned `node_modules` that
  points outside the project.

## What changed and why

- **Dependency.** `@playwright/test` **1.66.1**, exact-pinned. It's listed in
  `tests/dependency-pins.test.ts` and in `specs/tech-stack.md` ("Testing & quality").
- **`playwright.config.ts`.**
  - One `setup-<host>` and one `<host>` project per host, with `dependencies`.
  - Chromium (`devices["Desktop Chrome"]`), `retries` 1 in CI, `trace: on-first-retry`, reporters
    `list`, `html` and `github` in CI. `workers: 3`, one per host.
  - The SriMart project also matches `cross-vendor.spec.ts`. The others don't.
- **`e2e/hosts.ts`.** Data only: the three staging hosts, `assertStagingHost`, `vendorSlugsFor`
  and the cross-vendor constants. Its fulfilment data came from the staging databases on 28 Dec:
  - **Aheed, both cells:** `COLLECTION`. The only buyable shared-cell product is MORINGA at 89p,
    under the £15 delivery minimum, and the collection minimum is 0.
  - **SriMart:** `DELIVERY` to `1 Bridge Street, Reading, RG1 2LU`. That postcode answered
    `DELIVERABLE` from `/api/address/lookup`. SriMart has no collection, and its minimum is £10.
- **`e2e/setup/host.setup.ts`** has three jobs:
  - It reads candidate products from the host's database, behind the same guard as the scripts,
    using `e2e/support/run-product.ts`.
  - It confirms the product page shows an enabled "Add to cart", and writes `run.json` (run id,
    guest email, product).
  - It signs in the customer and staff once and saves both sessions to
    `e2e/.state/<host>/`, which is gitignored.
- **`e2e/journeys/critical-journeys.spec.ts`.** Journeys 1 to 5, in serial mode. Each test makes
  its own browser context. Journey 2 records its order number in `orders.json`, which journeys 4
  and 5 read.
- **`e2e/journeys/cross-vendor.spec.ts`.** Aheed's e2e staff member signs in on SriMart and must
  see the `PanelRefusal` "Staff only" heading, with no `/staff/orders/…` links.
- **`e2e/support/`.**
  - `stripe-checkout.ts` holds every Stripe selector.
  - `shop.ts` signs in, adds to the basket, submits checkout and checks the confirmed state.
  - `state.ts` handles the per-host files.
  - `run-product.ts` holds the pure product choice and the read-only loader.
- **`scripts/lib/e2e-roster.ts`.** Data only:
  - the accounts `e2e-customer@example.com`, `e2e-staff-aheed-food-centre@example.com` and
    `e2e-staff-srimart@example.com`
  - `e2eAccountsFor(dbEnv)`, `isE2eOrder` and `E2E_EMAIL_PATTERN`
- **`scripts/lib/e2e-db-guard.ts`.** `checkE2eDatabase`, the allowlist plus the production-file
  refusal, together with `productionHostsUnder`, `dbEnvArg` and `resolveGuardedDatabase`.
- **`scripts/e2e-accounts.ts`.** It runs the password check and the guard, then dynamically
  imports Prisma, Better Auth and `./demo-accounts`. It calls
  `addDemoAccounts(…, e2eAccountsFor(dbEnv), null)`.
- **`scripts/demo-accounts.ts`.** `addDemoAccounts` gained two parameters, `roster` (default
  `DEMO_ACCOUNTS`) and `legacyOf` (default `legacyDemoEmail`; `null` skips the legacy lookup and
  rename). A demo call behaves exactly as before, and `tests/demo-accounts.test.ts` still passes
  unchanged.
- **`scripts/e2e-cleanup.ts`.**
  - `cleanupE2eOrders(tx)` narrows candidates in the query, then re-applies `isE2eOrder` row by
    row before deleting anything.
  - It restores `TRACKED` stock for orders that aren't `CANCELLED`, deletes the orders (children
    cascade), then deletes their addresses where `userId` is null and no order remains.
  - Everything runs in one `$transaction` with a 30-second timeout.
- **CI.**
  - `.github/workflows/staging-e2e.yml` is new, with job `suite`.
  - `deploy-staging.yml` gains job `e2e`.
  - `gates.yml` gains job `staging-e2e`, with `if: github.base_ref == 'main'`.
- **`vitest.config.mts`** excludes `e2e/**`. **`package.json`** gains `"e2e": "playwright test"`.
  **`.gitignore`** gains `/playwright-report/`, `/test-results/` and `/e2e/.state/`.
- **Docs.** `operator-runbook.md` gains the section "Staging regression suite (#440)", taking it to
  version 1.4.0. `tech-stack.md` goes to 1.9.0.
- **Tests.** `tests/e2e-staging-suite.test.ts` has 28 tests, covering R3, R5, R6, R7, R8 and R9.
- **Not `#440`, carried here.** `specs/2026-12-28-critical-alerting/validation.md:170` quoted the
  Google group's display name (an old spelling of the company name), which failed `tests/company-name.test.ts`.
  I reworded it to "the owner's Google Groups enquiries list".

**Live evidence from Build.** This isn't validation, which must be re-run from a fresh context.
- On 28 Dec 2026, about 22:55 to 23:00 UTC, `npm run e2e` from this machine against staging: 19
  passed, 0 skipped, 1.3 minutes.
- The two runs before it failed only journey 1 (see Deviations). They placed no orders.
- After each run, `e2e-cleanup` removed the orders:
  - shared cell: 4 orders, 4 stock lines restored, 3 addresses
  - AFC cell: 2 orders, 2 stock lines restored, 2 addresses
- Exploring Stripe's page placed 5 more SriMart orders under `e2e-guest-explore@example.com`. The
  first cleanup removed them all.

## Decisions taken during the build

- **The e2e password** was generated locally (24 random bytes, base64url) into
  `secrets/e2e-staging.vars` in the main checkout. That file is gitignored by `secrets/*.vars`.
  - It holds `E2E_ACCOUNT_PASSWORD` and `E2E_DB_HOSTS` (the two staging Neon direct hosts,
    `ep-damp-snow-…` and `ep-shiny-thunder-…`).
  - It was never printed. The owner copies it into GitHub with the piped command in the runbook.
  - The e2e accounts on both staging databases were created with it.
- **Three things are guarded, not just the writes:**
  - the setup step's database read, so the suite can't read a production database either
  - the scripts' writes
  - the `assertStagingHost` call in the config
- **The scripts take the URL only from `--db-env`'s named variable.** `demo-accounts.ts` imports
  `dotenv/config`, but `e2e-accounts.ts` loads it dynamically after the guard has already chosen
  the URL. So `.env` can't redirect the target.
- **One journeys file in serial mode,** not five files. Playwright spreads files across workers, and
  journeys 4 and 5 need journey 2's order. The cost is that a failure in an early journey skips the
  rest on that host. With `retries: 1` in CI, the whole serial group retries.
- **The cross-vendor check is its own file,** matched only by the SriMart project. It's absent
  elsewhere rather than skipped, so a run shows 0 skips.
- **Product choice:**
  - untracked first, then the smallest run quantity, then the slug
  - a tracked product needs at least 5 in stock, and at least twice the run quantity, because a run
    places two orders
  - the delivery minimum is the higher of the vendor minimum and any delivery-area override
- **Waiting for the commit.** The step polls `/api/health` every 30 seconds, up to 40 times. A
  host's `commit` must be a non-empty prefix of `expected_commit`. On `workflow_dispatch` there's
  no expected commit, so there's no wait.
- **Missing configuration** fails the first step, which checks the secret and the variable,
  before checkout.
- **No unit test drives the browser code** (`shop.ts`, `stripe-checkout.ts`). Its proof is a live
  run (R19).

## Deviations from the spec

1. **R10, journey 1.** On every staging host, a search result's title link opens the Quick View
   dialog, not `/products/<slug>`. The first two live runs failed exactly there. Journey 1 now
   searches, opens the result, checks the Quick View heading and clicks
   "Add <name> to cart" in the dialog. R10's text was amended at Build. Journeys 2 and 3 still add
   from `/products/<slug>`.
2. **R14, where the status moves.** The one forward "Mark …" button is on the `/staff/orders`
   queue row (`app/(admin)/staff/orders/page.tsx:252`), not on the detail page. Journey 5 opens
   `/staff/orders?q=<orderNumber>`, clicks the row's "Mark …" button, then opens
   `/staff/orders/<orderNumber>` and checks the new status label there after a reload.
3. **R14, the account name.** The spec text says `e2e-staff-aheed@example.com`. The real vendor
   slug is `aheed-food-centre`, so under R5's own rule (`e2e-staff-<vendorSlug>`) the account is
   `e2e-staff-aheed-food-centre@example.com`.
4. **R7, cancelled orders.** Cleanup skips stock restoration for orders already `CANCELLED`, because
   both of the app's cancel paths already restore tracked stock. This was added to R7's text at
   Build.
5. **R9, the product.** The spec expects untracked stock first. **No staging vendor has an
   untracked product** (28 Dec), so the tracked fallback, with stock put back by cleanup, is the
   live path on all three hosts. The products chosen were:
   - shared-cell Aheed: MORINGA (89p)
   - SriMart: LED Desk Lamp
   - AFC: "31/40 Headless, Skin-on Prawns – 400g"
6. **R9, which UI files sign in.** The validation row greps `e2e/journeys` for `/login`, which
   finds nothing, because sign-in goes through `shop.ts`'s `signIn()`. Check usage instead:
   `signIn(` is called in `e2e/journeys/cross-vendor.spec.ts` only, and `saveSignedInState(` in
   `e2e/setup/host.setup.ts` only.
7. **R16, workflow lint.** `npx actionlint` isn't installable from npm (`ETARGET`). The three
   workflow files were parsed with `js-yaml`, and the job lists came out as expected. Validation
   can use actionlint's binary release, or review by reading.

## Known-shaky areas

- **Stripe's hosted page.** Selectors were measured once, on 28 Dec:
  - the "Card" button in the first iframe
  - fields `email`, `number`, `expiry`, `cvc` and `name` in the `elements-inner` frame
  - the submit button named exactly "Pay"

  Stripe also showed an Onelink (Link) "save my info" opt-in, checked by default, which didn't
  block payment. Stripe can change any of this without notice.
- **CI has never run this.** Owner steps 1 and 2 (secret and variable) aren't done yet, so
  `staging-e2e.yml` has run nowhere. The first real run is the `deploy-staging` run after the merge
  (R22). Things not yet seen in CI:
  - `npx playwright install --with-deps chromium` on the runner
  - `secrets: inherit` passing environment secrets into a reusable workflow that names
    `environment: staging`
  - the health-wait loop
- **Is `staging-e2e / suite` really the check name?** It follows from caller job `staging-e2e` plus
  called job `suite`. Confirm it on the first promotion PR before the owner adds it to
  `protect-main`.
- **Connection resets from this machine** to Cloudflare happened during exploration. The local run
  wasn't hit, but R19 may need one re-run.
- **The saved address.** Cleanup keeps the e2e customer's saved delivery address on SriMart, so it
  may grow one row per run. That's tracked as `#1943` (Backlog, P10).
- **R21 (no `ErrorEvent` rows) wasn't measured at Build.** The run window is recorded in the
  worktree's `misc/run-start.txt` and `misc/run-end.txt`, but those are from the first, failed run.
  Validation should take its own window.
- **`addRunProductToBasket`** waits for `networkidle` after each "Increase quantity" click. Every
  host's run quantity is 1 today, so that loop has never run.
- **Journey 5 changes a real staging order's status** to the next one, then cleanup deletes the
  order. Status emails go only to staging's allowlist, so none are sent to `@example.com`.
