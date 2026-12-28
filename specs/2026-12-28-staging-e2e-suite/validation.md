# Staging regression suite: five Playwright journeys on the three staging hosts, gating promotion (validation)

> **Testing Strategy (Lean 80/20 Model)**
> Provide enough testing to give confidence without creating unnecessary or duplicate tests. Avoid testing the same behaviour multiple times at different levels unless doing so provides additional confidence.
>
> **The Main Principle:**
> - **Build:** Did we build the component correctly?
> - **Validate:** Does the feature work correctly in the real system?
> - **Release:** Is the complete system safe, reliable, and ready for users?

## Testing Areas

This slice is itself system/end-to-end testing. Its own correctness is checked at two levels:
- **Unit:** the host refusal, the roster, the account script, the cleanup selection and the
  database guard, each with a fake client.
- **Live:** the suite run against real staging, then the read-only counts that show it cleaned up
  and raised no errors.

The guard (R8) and the cleanup selection (R7) are the two places where a mistake would damage data.
They're tested on both sides: what they allow and what they refuse.

**Before any command that touches a database:** check `DIRECT_URL`, `DATABASE_URL` and
`AFC_DIRECT_URL` in the process environment **one at a time**, never with a single `printenv A B`.
Print the host only, and confirm each one is a staging host (`CLAUDE.md`, "Config & secrets"). The
staging values live in `secrets/merqify-staging.vars` (shared cell) and `secrets/afc-staging.vars`
(AFC cell) in the main checkout. `E2E_ACCOUNT_PASSWORD` comes from the owner. Never print it.

---

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1  | Unit | `node -e "console.log(require('./package.json').devDependencies['@playwright/test'])"` prints a bare version with no `^` or `~`. `npx vitest run tests/dependency-pins.test.ts --maxWorkers=4` passes and its source contains that exact version string. `grep -n -i playwright specs/tech-stack.md` shows a line in "Testing & quality" naming the same version. |
| R2  | Unit | Read `playwright.config.ts` and confirm each R2 setting: `testDir: "e2e"`, Chromium only (`grep -n -E "webkit\|firefox\|webServer" playwright.config.ts` prints nothing), setup and journey projects per host with the `dependencies` link, the `retries`/`trace` values and the reporters. Run `npx playwright test --list`: it exits 0 and lists tests under exactly three host projects plus their setup projects. `git check-ignore playwright-report test-results` prints both. |
| R3  | Unit | `npx vitest run --maxWorkers=4 tests/e2e-hosts.test.ts` (or the file the build names) passes. Read it: it asserts the three staging hosts are accepted and that each of `aheed.merqify.com`, `srimart.merqify.com`, `aheedfoodcentre.co.uk` and `www.aheedfoodcentre.co.uk` throws. `grep -n assertStagingHost playwright.config.ts` shows it is called. |
| R4  | Unit | `npx vitest run --maxWorkers=4` reports no file under `e2e/` (check `--reporter=verbose` output: `grep -c "e2e/"` is 0). `npm run e2e -- --list` exits 0. Add a type error to a file in `e2e/` temporarily: `npx tsc --noEmit` reports it. Revert it. |
| R5  | Unit | The roster test passes and asserts the three properties. `grep -n -E "^import" scripts/lib/e2e-roster.ts` shows no Prisma or Better Auth import. |
| R6  | Unit | Its unit test passes and proves that no `DEMO_ACCOUNTS` address is written. `E2E_ACCOUNT_PASSWORD= npx tsx scripts/e2e-accounts.ts add --db-env DIRECT_URL` exits non-zero, names the variable, and constructs no client (the guard runs first, or the password check does; either refusal happens before any write). `grep -n demoAuthOptions scripts/e2e-accounts.ts` shows the reuse. |
| R7  | Unit | Its unit tests pass. Read them: an order outside the e2e-marked definition stays in the fake, and a `TRACKED` line's quantity is added back to stock. Read the selection in `scripts/e2e-cleanup.ts`: it matches the e2e-marked definition in `requirements.md` exactly, and no wider pattern such as `%@example.com` or `e2e%` without the domain. |
| R8  | Unit | The guard tests pass and cover four cases: host not listed (refused), `E2E_DB_HOSTS` empty (refused), host in a production vars file (refused), listed host in pooled or direct form (allowed). Live negative: with `E2E_DB_HOSTS` set to a dummy host, `npx tsx scripts/e2e-cleanup.ts --db-env DIRECT_URL` exits non-zero before connecting. `grep -n -i -E "force\|override\|skip" scripts/e2e-cleanup.ts scripts/e2e-accounts.ts` finds no bypass. |
| R9  | System | Covered by R19's run: each host's setup project passes. Read the setup file: it picks the product by the R9 preference order, signs in through `/login` twice, and saves the storage state. `grep -rn "/login" e2e/journeys` matches only the R14 cross-vendor step. |
| R10 | System | R19: journey 1 passes on all three hosts. |
| R11 | System | R19: journey 2 passes on all three hosts. In the HTML report, the trace or the steps show the page at `checkout.stripe.com` and the return to `/checkout/<orderNumber>` showing the confirmed state. |
| R12 | System | R19: journey 3 passes on all three hosts. |
| R13 | System | R19: journey 4 passes on all three hosts, including the wrong-email case. |
| R14 | System | R19: journey 5 passes on all three hosts, and the cross-vendor step passes on `srimart-staging.merqify.com`. It shows as a single named test there and is skipped or absent elsewhere. |
| R15 | Unit | `grep -rln "checkout.stripe.com" e2e/ playwright.config.ts` prints only `e2e/support/stripe-checkout.ts`. The journey ordering is serial per host (`grep -rn "serial" e2e/`, or project dependencies in the config). |
| R16 | Unit | Read `.github/workflows/staging-e2e.yml` and tick each R16 item: triggers, job id `suite`, environment, concurrency, the step order, `if: always()` on the final cleanup and the upload, and the missing-secret or missing-variable failure. Run `npx --yes actionlint .github/workflows/staging-e2e.yml .github/workflows/gates.yml .github/workflows/deploy-staging.yml` (or the repo's existing workflow lint, if any): no errors. |
| R17 | Unit | `git diff origin/staging -- .github/workflows/deploy-staging.yml` shows only the added `e2e` job, with `needs: [deploy, deploy-afc]`, `expected_commit: ${{ github.sha }}` and `secrets: inherit`. |
| R18 | Unit and CI | `git diff origin/staging -- .github/workflows/gates.yml` shows only the added `staging-e2e` job with `if: github.base_ref == 'main'`. On this slice's own PR into `staging`, `gh pr checks <N>` shows `staging-e2e / suite` as skipped and `quality / quality`, `quality / kms` and `docs-gates` as pass. |
| R19 | System | Run from the worktree with the staging variables exported, checking hosts first per the note above. Run `npx tsx scripts/e2e-accounts.ts add --db-env DIRECT_URL`, then the same with `--db-env AFC_DIRECT_URL`, then `npx tsx scripts/e2e-cleanup.ts` for each, then `npm run e2e`. Every command exits 0. The list reporter shows every test passed on all three host projects, and the only skip is the shared-cell-only step on the AFC host. If this machine's Cloudflare connection resets make a test flaky (`local-dev-playbook.md`), re-run once and record it. A second failure is a real failure. |
| R20 | System | After R19's final cleanup, run a read-only count against each staging database: orders whose `guestEmail` matches `^e2e-[^@]*@example\.com$`, plus orders whose user's email is in the roster. It must be **0**. Use a `tsx` one-off with the bare client and `findMany`/`count` only. No `prisma migrate` or `db` command. |
| R21 | System | Note R19's start and end times (UTC). Count `ErrorEvent` rows with `createdAt` in that window in each staging database: **0**. If not 0, record each row's `path`, `method` and `message`, and decide whether it was caused by the suite (fail) or by unrelated traffic (report it, with evidence). |
| R22 | CI (Ship) | After the squash merge, run `gh run list --workflow deploy-staging.yml --limit 1` and then `gh run view <id>`: the job `e2e / suite` is `success`, and `gh run view <id> --json jobs` lists it. The run's artifacts include the Playwright report. |
| R23 | Doc | Read the runbook section and tick each R23 item. `grep -n "staging-e2e / suite" docs/developer-portal/sdd/operator-runbook.md` matches. No secret value appears in it (`grep -n -i -E "password\s*[:=]" docs/developer-portal/sdd/operator-runbook.md` shows nothing new). |
| R24 | Unit | `npm run kms:validate` shows `invalid front-matter (failing): 0`. `npm run kms:check-generated` exits 0. `npm run kms:coverage` exits 0, and if `-- --update` was needed, `git diff` of the baseline touches only the new directory's line. Build `kms/site-internal` after the docs edits (`CLAUDE.md`, "Commands"). |
| R25 | Gate | `git diff origin/staging -- CHANGELOG.md` shows a new `[Unreleased]` entry naming `#440`. |
| R26 | Gate | `npm run lint`, `npm run typecheck` (or `npx tsc --noEmit`), `npx vitest run --maxWorkers=4` (run alone) and `npm run format:check` all exit 0. A local format flag on a file this slice didn't touch is checked against `git show HEAD:<file>` before acting (CRLF). |

## Staging checks

### SC-1: The suite ran green on staging after the deploy

- **Covers:** #440
- **Prerequisites:** none. This is read from GitHub, with no sign-in to the shop.
- **Automated tests:** `e2e/journeys/*.spec.ts`

1. Open the repository's Actions tab, choose **deploy-staging**, and open the newest run on
   `staging`.
   *Expected:* a job called **e2e / suite** that finished green. **Fail** if it is missing, red or
   was cancelled.
2. In that run, open the **Artifacts** list and download the Playwright report.
   *Expected:* the report lists the five journeys for each of the three staging shops, all passed.
   The one extra staff check appears only for SriMart.

### SC-2: No test orders are left in the staff order list

- **Covers:** #440
- **Prerequisites:** the demo store-admin account for aheed-staging (password from the owner).

1. Sign in at https://aheed-staging.merqify.com/login and open **Staff → Orders**.
   *Expected:* no order from an `e2e-…@example.com` customer in the list. **Fail** if any appears
   after the suite's run has finished.
2. Do the same at https://staging.aheedfoodcentre.co.uk/login.
   *Expected:* the same: no `e2e-` orders.

### SC-3: A promotion PR waits for the suite

- **Covers:** #440
- **Prerequisites:** owner step 3 done (`staging-e2e / suite` is in the `protect-main` ruleset's
  required checks).

1. Open the next "Promote … to production" PR and look at its checks.
   *Expected:* a check named **staging-e2e / suite**, which is required. While it runs, or if it
   fails, the merge button is blocked. **Fail** if the PR can merge without it.
