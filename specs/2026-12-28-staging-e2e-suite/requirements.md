# Staging regression suite: five Playwright journeys on the three staging hosts, gating promotion (requirements / acceptance criteria)

This is Phase 0 slice 3 of the MerQify Target Architecture v1.0 (`#1931`), issue `#440`. It adds a
Playwright harness and five critical journeys: browse, guest checkout, signed-in checkout, guest
order lookup, and staff. They run in Chromium against the three staging hosts:

- `aheed-staging.merqify.com`
- `srimart-staging.merqify.com`
- `staging.aheedfoodcentre.co.uk`

The suite runs after every staging deploy, and again as a required check on every promotion PR into
`main`. That check first proves the hosts run the PR's head commit. The suite signs in with dedicated
`e2e-…@example.com` accounts, marks its orders by e2e email, and deletes them after every run. Its
database writes are refused unless the host is on an explicit staging allowlist. `plan.md` gives the
reasoning and the owner's three decisions of 28 Dec 2026.

Terms used below:
- **Shared cell:** the Aheed and SriMart staging hosts and their one database, reached by
  `DIRECT_URL` in the GitHub `staging` environment.
- **AFC cell:** `staging.aheedfoodcentre.co.uk` and its database, reached by `AFC_DIRECT_URL`.
- **E2e-marked order:** an `Order` whose `guestEmail` matches `^e2e-[^@]*@example\.com$`, or whose
  user's email is in the e2e roster (R5).

## Harness

R1. `package.json` lists `@playwright/test` in `devDependencies` at an exact version, with no `^`
    or `~`. `tests/dependency-pins.test.ts` asserts that exact string, and `specs/tech-stack.md`
    ("Testing & quality") names Playwright, the pinned version and its purpose.

R2. `playwright.config.ts` exists at the repo root with these settings:
    - `testDir: "e2e"`
    - Chromium only. No `webkit` or `firefox` project, and no `webServer`.
    - One setup project and one journey project per host in R3. Each journey project has the
      host's `https://` origin as `baseURL` and depends on that host's setup project.
    - `retries` is `1` when `CI` is set and `0` otherwise. `trace` is `"on-first-retry"`.
    - Reporters are `html` (written to `playwright-report/`) and `list`, plus `github` when `CI` is
      set.

    `playwright-report/` and `test-results/` are in `.gitignore`.

R3. `e2e/hosts.ts` exports the target list, exactly the three staging hosts above. Each entry
    carries:
    - the hostname
    - the vendor slug
    - which database variable it reads (`DIRECT_URL` or `AFC_DIRECT_URL`)
    - whether it is on the shared cell
    - the fulfilment data journeys 2 and 3 need (method, plus a postcode in that vendor's delivery
      area if delivery is used)

    An exported `assertStagingHost(host)` throws for any hostname not on the list. It throws in
    particular for the production hosts `aheed.merqify.com`, `srimart.merqify.com`,
    `aheedfoodcentre.co.uk` and `www.aheedfoodcentre.co.uk`. `playwright.config.ts` calls it for
    every project's host. A unit test under `tests/` proves both outcomes.

R4. `vitest.config.*` excludes `e2e/**`, so `npx vitest run` runs no file under `e2e/`.
    `package.json` has an `e2e` script that runs `playwright test`. `tsc --noEmit` and `npm run lint`
    both cover `e2e/` and `playwright.config.ts`.

## Accounts and data

R5. `scripts/lib/e2e-roster.ts` is a data-only module, with no Prisma or Better Auth import. It
    lists:
    - `e2e-customer@example.com`, platform role `CUSTOMER`, no vendor role
    - for each vendor slug in R3, `e2e-staff-<vendorSlug>@example.com`, platform role `CUSTOMER`,
      vendor role `STAFF` on that vendor

    A unit test asserts three things:
    - every address matches `^e2e-[^@]*@example\.com$`
    - no address is in `DEMO_ACCOUNTS` (`scripts/lib/demo-roster.ts`)
    - no entry has platform role `ADMIN` or vendor role `ADMIN`

R6. `scripts/e2e-accounts.ts add` is idempotent and creates or reconciles the roster entries in the
    target database, with `emailVerified` set to true and the R5 memberships.
    - On the shared-cell database that means every roster entry. On the AFC-cell database it means
      the customer plus the staff entries for vendors that exist there.
    - It reads the password from `E2E_ACCOUNT_PASSWORD`. If that is empty or shorter than 8
      characters, it exits non-zero with a message naming the variable, before any write.
    - It signs accounts up through the same email-free Better Auth instance that
      `scripts/demo-accounts.ts` uses (`demoAuthOptions`), so no verification email is sent. It
      reuses that code, not a copy.
    - It doesn't create, change or delete any row belonging to a `DEMO_ACCOUNTS` address. A unit
      test with a fake client proves this.
    - It takes the database URL from `--db-env <DIRECT_URL|AFC_DIRECT_URL>`.

R7. `scripts/e2e-cleanup.ts` deletes every e2e-marked order in the target database, and nothing
    else.
    - In the same transaction it does two things:
      - for each deleted order line whose product is `TRACKED`, it adds the line's quantity back
        to that product's stock. It skips orders already `CANCELLED`, because the app put their
        stock back when it cancelled them (`lib/repositories/orders.ts`, both cancel paths).
        This clause was added at Build.
      - it deletes each deleted order's `Address` row when no other `Order` row references it and
        it belongs to no user
    - It prints the number of orders, restored stock lines and addresses it removed.
    - It runs in Node with the bare `@prisma/client` and takes `--db-env` as in R6.
    - Unit tests with a fake client prove two things:
      - the order selection is exactly the e2e-marked definition, with an order outside it left
        untouched
      - tracked stock is restored by the line quantity

R8. Before either script builds a Prisma client, it refuses (exit non-zero, no client built, no
    write) when any of these holds:
    - The URL's host, normalised by `normalizeHost` from `scripts/lib/protected-hosts.ts`
      (lower-case, `-pooler` removed), isn't in the comma-separated variable `E2E_DB_HOSTS`, also
      normalised.
    - `E2E_DB_HOSTS` is empty.
    - The host is named by any of `secrets/merqify-production.vars`, `secrets/afc-production.vars` or
      `secrets/production.vars` that exists.

    There is no flag, variable or parameter that skips this. Unit tests prove all three refusals and
    the one allowed case.

## Journeys

R9. A setup file under `e2e/` runs once per host before that host's journeys. It does three things:
    1. Picks the run product: an active product of the host's vendor, priced above 0, whose
       product page shows an enabled add-to-basket control. It prefers `stockMode` `UNTRACKED` or
       `INFINITE`. Otherwise it takes `TRACKED` with at least 5 in stock. If neither exists, it
       fails with a message naming the vendor.

       It also works out the run quantity: the smallest quantity whose subtotal reaches the
       vendor's minimum order for the R3 fulfilment method (`minimumOrderPence` or
       `collectionMinimumOrderPence`, where 0 means no minimum), never less than 1. For a
       `TRACKED` product the stock must cover it.
    2. Generates a run id, used for the guest email `e2e-guest-<runId>@example.com`.
    3. Signs in through the storefront's `/login` form as `e2e-customer@example.com` and as
       `e2e-staff-<vendorSlug>@example.com`, and saves each session to a Playwright storage-state
       file.

    No journey file signs in through the UI, except R14's one cross-vendor sign-in.

R10. Journey 1 (browse) starts at `/`. It reaches the run product through the header search, opens
     it from the results, and adds one to the basket. It passes when the basket shows exactly one
     line, carrying the run product's name.

     Changed at Build. On staging, a search result's title opens the Quick View panel, not the
     product page, so journey 1 adds the product from Quick View. Journeys 2 and 3 add from the
     product page (`/products/<slug>`), so both entry points stay covered.

R11. Journey 2 (guest checkout) runs in a context with no session. It first adds the run product,
     at the run quantity, from its product page; it doesn't rely on journey 1's basket. Then it
     does the following:
     1. Checks out as a guest with the run's guest email and the host's fulfilment data from R3,
        choosing the first available slot when the checkout asks for one.
     2. Is sent to Stripe's hosted checkout page.
     3. Pays with card `4242 4242 4242 4242`, any future expiry, any CVC.
     4. Returns to `/checkout/<orderNumber>`.

     It passes when that page shows the confirmed state within 90 seconds, and the order number is
     recorded for journeys 4 and 5.

R12. Journey 3 (signed-in checkout) runs as R11 with the e2e customer's session, using no guest
     email. It passes when the order is confirmed and `/account/orders` lists its order number.

R13. Journey 4 (guest order lookup) submits `/orders/lookup` twice:
     - with journey 2's order number and guest email, which shows that order
     - with the same order number and `e2e-wrong@example.com`, which shows the page's generic
       not-found message and none of the order's details

R14. Journey 5 (staff) runs with the e2e staff session. It does the following:
     1. Opens `/staff/orders` and finds journey 2's order number.
     2. Opens `/staff/orders/<orderNumber>`.
     3. Moves the order's status on one step from `CONFIRMED`.

     It passes when the new status shows on the page after a reload.

     On the SriMart staging host only, a fresh browser context also signs in as
     `e2e-staff-aheed@example.com` and opens `/staff/orders`. That step passes when the
     `PanelRefusal` screen shows and no order row is rendered.

R15. Within a host, journeys run in the order 1 to 5, serially (`test.describe.configure({ mode:
     "serial" })` or project dependencies). Hosts may run in parallel. Every reference to Stripe's
     hosted-page selectors or to `checkout.stripe.com` lives in one module,
     `e2e/support/stripe-checkout.ts`, and no other file contains the string `checkout.stripe.com`.

## CI

R16. `.github/workflows/staging-e2e.yml` exists with these triggers and job settings:
     - Triggers `workflow_call`, with an optional string input `expected_commit`, and
       `workflow_dispatch`.
     - One job with id `suite`, `runs-on: ubuntu-latest`, `environment: staging`, and job-level
       `concurrency: { group: staging-e2e, cancel-in-progress: false }`.

     Its steps, in order:
     1. Check out and run `npm ci`.
     2. Run `npm run db:generate`.
     3. Run `npx playwright install --with-deps chromium`.
     4. When `expected_commit` is set, poll every 30 seconds for up to 20 minutes until all three
        hosts' `/api/health` `commit` is a prefix of `expected_commit`. If not, fail with a message
        naming each lagging host and the commit it reports.
     5. Run `e2e-accounts add` for both `--db-env` values.
     6. Run `e2e-cleanup` for both.
     7. Run `npm run e2e`.
     8. Run `e2e-cleanup` for both again, with `if: always()`.
     9. Upload `playwright-report/` as an artifact, with `if: always()`.

     It reads `E2E_ACCOUNT_PASSWORD` from `secrets` and `E2E_DB_HOSTS` from `vars`. If either is
     empty, the job fails at its first step with a message naming the missing one. It never passes
     by skipping.

R17. `.github/workflows/deploy-staging.yml` has a job `e2e` with `needs: [deploy, deploy-afc]`.
     It `uses: ./.github/workflows/staging-e2e.yml`, passes `expected_commit: ${{ github.sha }}`
     and `secrets: inherit`. The existing jobs' order and steps are unchanged.

R18. `.github/workflows/gates.yml` has a job `staging-e2e` with
     `if: github.base_ref == 'main'`. It uses `./.github/workflows/staging-e2e.yml` with
     `expected_commit: ${{ github.event.pull_request.head.sha }}` and `secrets: inherit`, so its
     check is reported as `staging-e2e / suite`. On a PR into `staging` the job is skipped. The
     existing `quality` and `docs-gates` jobs are unchanged.

## Live proof

R19. **Run locally before merging.** With `E2E_ACCOUNT_PASSWORD`, `E2E_DB_HOSTS`, `DIRECT_URL` and
     `AFC_DIRECT_URL` set to staging values, three commands each exit 0:
     - `npx tsx scripts/e2e-accounts.ts add` for each database
     - `npx tsx scripts/e2e-cleanup.ts` for each database
     - `npm run e2e`

     The `npm run e2e` run reports every journey test passed on all three hosts, with none skipped
     except a test marked shared-cell-only on the AFC host.

R20. **The run leaves nothing behind.** After R19's final cleanup, a read-only count of e2e-marked
     orders is 0 in each staging database.

R21. **The run raises no errors.** The R19 run, from its first journey to its last, adds no
     `ErrorEvent` row in either staging database. Checked with a read-only count of rows whose
     `createdAt` falls in the run's window.

R22. **After the merge to `staging`,** the triggered `deploy-staging` run's `e2e / suite` job
     concludes `success`, and its report artifact exists. This is verified at Ship.

## Docs and gates

R23. `docs/developer-portal/sdd/operator-runbook.md` has a section "Staging regression suite
     (#440)" stating:
     - what runs, where and when (R16 to R18)
     - how to run it locally (R19's variables, never their values)
     - how to read a red run: the report artifact, and the trace on retry
     - how to count green `deploy-staging` runs in a row with
       `gh run list --workflow deploy-staging.yml`
     - the three owner steps from `plan.md`, with step 3's "not before the job exists on staging"
       condition
     - a numbered post-ship sanity-check guide with expected results and a "Last run:" line

     The same section shows the required check name `staging-e2e / suite`.

R24. `npm run kms:validate` reports 0 failing, `npm run kms:check-generated` passes, and
     `npm run kms:coverage` passes, with any baseline update scoped to the directory this slice
     added.

R25. `CHANGELOG.md` updated (Gate 4).

R26. `lint`, `typecheck`, `test` and `format:check` all remain green after this slice.
