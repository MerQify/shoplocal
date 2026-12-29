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

## Run 1: Validate, 29 Dec 2026

**This validation is not independent.** It ran in the same Opus session that built the slice, with
no Clear. That was the owner's choice when asked at the start of Validate.

**Pre-flight.** All on `feature/440-staging-e2e`, from the worktree `E:\GitRepositories\shoplocal-wt-440`.
- `npm run lint` exits 0.
- `npm run format:check` passes.
- `npx tsc --noEmit` is clean.
- `npm run build` passes, and `check-client-syntax` reports 201 client files.
- `npx vitest run --maxWorkers=4`, first run: 1 failure, `tests/company-name.test.ts`. The cause
  was `build-notes.md:76`, which quoted the Google group's display name. **Fixed** by rewording it.
- After that fix and the R11 fix below, the run was repeated from the top: 580 files passed, 8342
  tests, 0 failed.

| Req | Result | Evidence |
|-----|--------|----------|
| R1 | Pass | `1.66.1` declared bare. The dependency-pins tests for it pass. `tech-stack.md:166` names it. |
| R2 | Pass | `testDir "e2e"`. No `webkit`, `firefox` or `webServer` (the only grep hit is a comment saying there isn't one). Setup and journey projects per host, with `dependencies`. Retries and trace as specified. Reporters `list`, `html`, and `github` in CI. `--list` shows 19 tests in 3 files. All three output paths are gitignored. |
| R3 | Pass | 7 host tests pass, including the four production hosts refused. `assertStagingHost` is called in the config. |
| R4 | Pass | 0 vitest test names under `e2e/`. A planted type error in `e2e/hosts.ts` was reported by `tsc` (reverted). eslint lints `e2e/` and `playwright.config.ts`. |
| R5 | Pass | 4 roster tests pass. The imports are `e2e/hosts` (data) and a type-only `demo-roster` import. |
| R6 | Pass | 2 tests pass. An empty `E2E_ACCOUNT_PASSWORD` exits 1, names the variable, and nothing is connected. `demoAuthOptions` is reused. |
| R7 | Pass | 4 cleanup tests pass. The query narrows by prefix and suffix, then `isE2eOrder`'s exact pattern decides each row. |
| R8 | Pass | 7 guard tests pass. Live negative: a staging host absent from `E2E_DB_HOSTS` was refused with exit 1, "Nothing was connected or written". No bypass flag exists. |
| R9 | Pass, with the build-notes deviation | Setup passed on all three hosts. UI sign-in: `signIn(` is called only in `cross-vendor.spec.ts`, and `saveSignedInState(` only in the setup file. The validation row's `/login` grep doesn't apply (build-notes deviation 6). |
| R10–R14 | Pass, after a fix | See "R11 fix" below. Final run: 19 passed, 0 skipped, 0 flaky, 1.2 minutes. A second confirmation run gave the same result. |
| R15 | Pass | Only `e2e/support/stripe-checkout.ts` contains `checkout.stripe.com`. `mode: "serial"` is set in the journeys file. |
| R16 | Pass | Read item by item. actionlint 1.7.12 (binary release, `-shellcheck=` off) found no errors in all three workflows. |
| R17 | Pass | The diff adds only the `e2e` job, with `needs: [deploy, deploy-afc]`, `expected_commit: github.sha` and `secrets: inherit`. |
| R18 | Pass | The diff adds only the `staging-e2e` job with `if: github.base_ref == 'main'`. CI half, verified at Ship: `staging-e2e` showed as skipping on PRs #1944, #1946, #1947 and #1948. |
| R19 | Pass | Accounts added and cleanup run on both databases, each exiting 0. Then `npm run e2e`: 19 passed. |
| R20 | Pass | After cleanup, a read-only count of e2e-marked orders is **0** on both databases. |
| R21 | Pass locally; **fails on CI until #1949** | Each CI run logs one checkout conflict on the shared-cell database (see "R22" below). Locally: 0 `ErrorEvent` rows on both databases in the run window (01:27:53 to 01:29:08 UTC). Also 0 across the whole session window, 01:15 to about 01:35 UTC, which includes the two failed runs. |
| R22 | Pass at Ship, after #1945 | Deploy run 52490136282: `e2e / suite` success. See "R22" below. |
| R23 | Pass | The section has everything R23 asks for: the check name appears 3 times, and the step-3 condition is present. The only password-like line reads the value from the file and contains no value. |
| R24 | Pass | `kms:validate` has 0 failing. `check-generated` is current. `kms:coverage` baseline matches. `kms/site-internal` was rebuilt after the last docs edit, with 461 pages indexed. |
| R25 | Pass | `[Unreleased]` has the `#440` entry. |
| R26 | Pass | See pre-flight. |

**R11 fix (`/fix`, in `e2e/support/shop.ts`).** Run 1 failed journey 3 on the AFC host. Checkout
was refused with "Please select one of these options", because the slot picker loads after the
method is chosen, so the helper had counted 0 slots and skipped choosing one. Run 2 then waited
correctly, but the hidden (`sr-only`) radio couldn't be clicked under the sticky header.

The fix:
1. Wait for `networkidle`.
2. When the "Choose a Time" heading is present, require a slot.
3. Check it with `force: true`.
4. Assert `toBeChecked()`.

The build-time run had passed only by chance of timing. Two full runs after the fix both passed,
19 of 19. Cleanup ran after every run.

**R22, first attempt at Ship (29 Dec 2026): failed, fixed in #1945.** After #1944 merged
(`25535158`), `deploy-staging` run 52477374116 deployed both cells, and the hosts reported the
commit. Then `e2e / suite` failed journey 2 on all three hosts, and journeys 3 to 5 didn't run.
Stripe's hosted page on GitHub's US runners has no "Card" button. It adds a USD/GBP toggle, a US
billing country with ZIP, and Link opt-in, so the helper timed out waiting for "Card". The run's
own cleanup left 0 e2e orders, and 0 `ErrorEvent` rows were logged from 08:09 UTC on. The fix
makes `stripe-checkout.ts` independent of layout. It can't be tested locally because the US layout
appears only from a US address. Local runs were also blocked that morning by TLS resets to every
staging host from this machine, about 40% of connections. R22 is re-checked by the next
post-deploy run.

**R22: passed on the fourth deploy (29 Dec 2026).** Three fixes were needed, all in
`e2e/support/stripe-checkout.ts`:

| PR | Merge | Deploy run | Fix | Result |
|----|-------|------------|-----|--------|
| #1946 | `3633da91` | 52482559384 | layout-independent search across frames | Reached Stripe, then failed forcing the hidden GBP radio, which Stripe re-renders |
| #1947 | `694ee1fa` | 52486041002 | the currency toggle is left alone: Adaptive Pricing keeps the session's `currency` and `amount_total` in GBP | Every attempt hung at `waitForLoadState("networkidle")`, which the trace showed. Stripe never goes idle, and the wait has no timeout |
| #1948 | `33030b36` | 52490136282 | the `networkidle` wait is removed | **`e2e / suite` success**: 18 passed, 1 flaky, 0 failed, in 3.8 minutes |

All three hosts' `/api/health` report `33030b3`, with `db.ok` and `reference.reachable` true and
2 sources. A read-only count afterwards found 0 e2e orders on both databases.

**The flaky test is a real product bug, `#1949`.** It was SriMart's journey 2, first attempt:
checkout never reached Stripe and the page rendered blank, and the retry passed. The shared-cell
database logged one `ErrorEvent` per CI run, at 08:45, 09:06 and 09:31 UTC. Each was
`POST /checkout` → `prisma.*.create()`: "Transaction failed due to a write conflict or a deadlock".
The AFC database logged 0. The Aheed and SriMart hosts share that database and check out at the
same moment. `placeOrder` (`lib/repositories/orders.ts:725`) is `Serializable` and has no retry,
so one checkout is aborted. R21 (0 `ErrorEvent` rows during a run) therefore **fails on CI runs**
until `#1949` is fixed. It passed in Run 1 only because local timing didn't collide. That's a
product defect the suite surfaced, not a suite defect.

**Spec note.** R14's text names `e2e-staff-aheed@example.com`, but R5's own rule
(`e2e-staff-<vendorSlug>`) with the real slug gives `e2e-staff-aheed-food-centre@example.com`. The
artifact follows R5, which is correct (build-notes deviation 3). No spec defect affects behaviour.
