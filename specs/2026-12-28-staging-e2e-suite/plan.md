---
id: staging-e2e-suite-plan
title: "Staging regression suite: five Playwright journeys on the three staging hosts, gating promotion (plan)"
audience: [dev]
type: spec
status: draft
version: "1.0.0"
updated: 2026-12-28
visibility: internal
summary: Phase 0 slice 3 (#440). Adds a Playwright harness with five critical journeys, run on all three staging hosts after every staging deploy and again as a required check on the promotion PR into main.
tags: [testing, e2e, playwright, ci, phase-0]
related: [tech-stack, operator-runbook, critical-alerting-plan]
---

# Staging regression suite: five Playwright journeys on the three staging hosts, gating promotion (plan)

**Goal:** a promotion to production can't merge unless five critical shopper and staff journeys
have just passed in a real browser on every staging host, against the exact commit being promoted.
This is slice 3 of the Phase 0 safety net (`#1931`). Phase 0's gate also asks for five green
staging deploys in a row, and this slice is what makes that count measurable.

## Starting position (checked 28 Dec 2026)

- The repo has no `playwright.config`, no `e2e/` folder and no Playwright dependency. This slice
  builds the harness before it writes the first journey.
- The issue text dates from P9. Where it differs, the Phase 0 decisions in `#1931` (26 Dec) win. Its
  "sequence after P9.1" note no longer applies, because P9.1 has shipped.
- Staging has three hosts. Two share one cell and one database:
  - `aheed-staging.merqify.com`, vendor Aheed
  - `srimart-staging.merqify.com`, vendor SriMart

  The Aheed Food Centre cell has its own database: `staging.aheedfoodcentre.co.uk`.

  `deploy-staging.yml` deploys them in two jobs, `deploy` (shared cell) and `deploy-afc`.
- The GitHub `staging` environment has no branch policy, so a job in a pull-request workflow can use
  it. It holds `DIRECT_URL` (the shared cell) and `AFC_DIRECT_URL`.
- Checkout is Stripe's hosted page. `lib/payments.ts` sets `success_url` to
  `/checkout/<orderNumber>?t=<token>`, and the confirmation page confirms payment itself through
  `lib/payment-check-service.ts`, so the journey doesn't depend on a webhook arriving.
- Staging email runs in allowlist mode (`wrangler.toml`, `EMAIL_RECIPIENT_MODE` unset). Mail to an
  address outside `EMAIL_ALLOWED_RECIPIENTS` is never sent, so `@example.com` e2e addresses are
  safe.
- **Rate limits.**
  - Sign-in allows 5 attempts per IP per vendor per minute (`lib/repositories/auth-rate-limit.ts`).
  - Order lookup allows the same (`order-lookup-rate-limit.ts`).

  The suite therefore signs each account in once per host, in a setup step, and reuses the session.
- **Stock.** `placeOrder` decrements stock only for `TRACKED` products. `UNTRACKED` and `INFINITE`
  products write no inventory.
- **Deletes cascade.** Every child of `Order` is deleted with it (`onDelete: Cascade`):
  - items
  - payment
  - status events
  - loyalty entries
  - discount use
  - refusals
  - reconciliation
  - recovery

  `Address` is a separate row.

## Scope (this slice)

**Harness.**
- `@playwright/test`, exact-pinned, Chromium only, run in GitHub Actions on Ubuntu.
- `playwright.config.ts` at the repo root.
- Specs live under `e2e/`, which Vitest is told to ignore. Vitest's default include also matches
  `*.spec.ts`, so without that exclusion `npx vitest run` would try to run Playwright files.
- `e2e/hosts.ts` is the one list of target hosts. It refuses anything else, and above all a
  production host.

**Five journeys per host,** run in order on each host, with the three hosts in parallel:
1. **Browse:** search for the run's product, open it and add it to the basket.
2. **Guest checkout:**
   - pay on Stripe's test-mode page with the `4242` test card
   - land on `/checkout/<orderNumber>`
   - see the order confirmed
3. **Signed-in checkout:** the same flow as the e2e customer, then the order appears under
   `/account/orders`.
4. **Guest order lookup:** journey 2's order is found with its email, and a wrong email gets the
   generic not-found answer.
5. **Staff:**
   - the e2e staff account finds journey 2's order in `/staff/orders`, opens it and moves its status
     on one step
   - on the shared cell only: Aheed's staff account, signed in on the SriMart host, gets the
     `PanelRefusal` screen at `/staff/orders`

   The Aheed Food Centre cell has one vendor, so it has no second vendor to be refused.

**Run product.** Before the journeys, a setup step reads each host's database and picks one active
product that can be bought and needs no stock tracking (`UNTRACKED` or `INFINITE`, price above 0).
Journeys 1 to 3 buy that product. If a vendor has none, the setup falls back to a `TRACKED` product
with at least 5 in stock, and cleanup puts the stock back.

**E2E accounts.**
- Every e2e account uses an `e2e-` prefix and an `@example.com` address, created without sending
  email:
  - `e2e-customer@example.com`, a plain customer, in each staging database
  - `e2e-staff-<vendorSlug>@example.com`, with a `STAFF` membership of that vendor
- They're kept as data only in `scripts/lib/e2e-roster.ts`.
- `scripts/e2e-accounts.ts add` creates them. It reuses `scripts/demo-accounts.ts`'s email-free
  Better Auth sign-up, made to take a roster, rather than copying it.
- The password is one secret, `E2E_ACCOUNT_PASSWORD`. The demo accounts are never read or written.

**Test orders and cleanup.**
- Guest orders use `e2e-guest-<runId>@example.com`. Signed-in orders belong to the e2e customer.
- `scripts/e2e-cleanup.ts` runs before and after the suite. It deletes every order with an e2e guest
  email or an e2e user, together with those orders' addresses where nothing else uses them. For any
  `TRACKED` line it adds the stock back, in the same transaction.
- Stripe's test-mode payments are left in Stripe. They're test data in a test account.

**A guard on every database write.** Both scripts refuse before they build a Prisma client unless
the database host (with Neon's `-pooler` removed) is in `E2E_DB_HOSTS`, a variable in the staging
environment. Locally they also refuse a host named by any production vars file that exists. There is
no override.

**CI.**
- `.github/workflows/staging-e2e.yml` is a reusable workflow (`workflow_call`, plus
  `workflow_dispatch` for re-runs once it's on `main`). Its one job, `suite`, runs these steps:
  1. wait until all three hosts' `/api/health` report the expected commit
  2. add the accounts
  3. clean up
  4. run the suite
  5. clean up again, always, even after a failure
  6. upload the report

  It runs in the `staging` environment, with `concurrency: staging-e2e` so two runs never share the
  e2e orders.
- **Called after every staging deploy:** a job `e2e` in `deploy-staging.yml` runs after both deploy
  jobs. This is the "green deploys in a row" record.
- **Called on every promotion PR:** a job `staging-e2e` in `gates.yml` runs only when the PR's base
  is `main`, with the PR's head commit. The required check is named `staging-e2e / suite`.

**Docs.**
- `specs/tech-stack.md` "Testing & quality" names Playwright and its pin.
- `docs/developer-portal/sdd/operator-runbook.md` gains a section with these parts:
  - how to run the suite locally
  - how to read a red run
  - the owner steps
  - the post-ship sanity-check guide, with a "Last run" line

## Key design decisions (owner, 28 Dec 2026, `#440` comment 8164171545)

1. **Promotion is blocked by a check on the promotion PR,** not by reading the last
   `deploy-staging` result. The check proves the hosts run the PR's own commit before it tests
   anything, so a stale green run can't stand in for the code being promoted.
2. **Dedicated e2e accounts,** not the demo accounts. Their orders are easy to pick out, and your
   manual testing and demo passwords stay separate.
3. **Orders are marked by e2e email and cleaned after every run.** Run products avoid tracked stock
   wherever possible. Without cleanup, about 6 orders per deploy would pile up on staging.

**Why one reusable workflow.** The two callers must not drift into running different suites. That's
the same reason `quality.yml` exists (`CLAUDE.md`, "add a check there, not to a caller").

**Why wait for the commit.** A promotion PR is often opened while `deploy-staging` is still running.
Without the wait, the check would test the previous deploy and report its result against the new
commit.

## Deliberately excluded

- **WebKit, Firefox and mobile emulation.** The iOS 15.4 floor is guarded at build time by
  `scripts/check-client-syntax.ts`. Measuring at device widths is a discovery-log item (line 1804)
  that this harness makes possible later. It isn't done here.
- **Visual regression and screenshot comparison.**
- **Journeys beyond the five.** Discounts, loyalty, slots, express delivery, refunds and staff tools
  other than order status stay out. Broader end-to-end coverage is a P10 theme driven by defects
  that escape to production.
- **Running against production, or production databases.** The host list and the database guard both
  refuse it.
- **Refunds or cancellations through Stripe.** Test-mode payments stay in Stripe.
- **Running the suite on PRs into `staging`.** The staging hosts don't run a feature branch's code,
  so a run there would test the wrong thing.
- **A local `npm run preview` target.** The suite targets deployed staging only.
- **Counting the five green deploys in a row.** That builds up after this ships. Reading it is a
  `gh run list` command in the runbook, not code.

## Open items carried forward

- **Owner steps.** merqify-ai has no admin rights on environments or rulesets.
  1. *Before Validate's live run:* set the secret `E2E_ACCOUNT_PASSWORD` in the GitHub `staging`
     environment.
  2. *Before Validate's live run:* set the variable `E2E_DB_HOSTS` in the same environment. It's the
     two staging database hosts, which I'll give you by hostname only.
  3. *After this merges to `staging` and its `e2e` job is green, and before the next promotion PR is
     merged:* add `staging-e2e / suite` to the `protect-main` ruleset's required checks. **Don't do
     this before the job exists on `staging`,** or every promotion PR is blocked by a check that
     nothing reports.
- **Phase 0 gate measurement** (five green deploys in a row) is tracked on `#1931`.
- **#438** comes next. It can use this suite to show that a rolled-back deploy is healthy.
