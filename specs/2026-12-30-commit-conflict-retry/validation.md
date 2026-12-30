# Checkout: also retry a serialization conflict raised at COMMIT (validation)

> **Testing strategy (lean 80/20)**
> - **Unit tests** cover the widened check and every caller's use of it, with the exact error shape
>   from the staging log.
> - **Integration** is the real-adapter probe forcing a conflict at `COMMIT`. It is the only row
>   that proves the fix, because the bug was a shape no hand-built double had predicted (`#232`).
> - **The system check** is the staging suite, as a regression check only. The flake was
>   intermittent, so one clean run proves nothing about the fix.
> - **No browser check is needed:** nothing visible changes, except that a shopper who loses at
>   `COMMIT` now reaches Stripe instead of an error page.

**Before any row that touches a database,** check `DIRECT_URL`, `DATABASE_URL` and `AFC_DIRECT_URL`
one at a time in the process environment, and print the host only (`CLAUDE.md`).

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1 | Unit | Run `grep -n "export function errorCodes" lib/repositories/serializable-retry.ts`; it must match. R6's `errorCodes` tests must cover every case R1 lists, including `cause: null` without a throw. |
| R2 | Unit | `tests/serializable-retry.test.ts` must assert every `true` and `false` case R2 lists, each by name. |
| R3 | Unit + review | Run `git diff origin/staging -- lib/repositories/serializable-retry.ts`. The only changes must be `errorCodes` and the body of `isSerializationConflict`. Then check that `git diff origin/staging -- tests/serializable-retry.test.ts` only adds lines and removes none. |
| R4 | Unit + review | Read the catch in `lib/repositories/auth-rate-limit.ts`. It must call `errorCodes` and check the four codes, with no other change to the function. R7's rate-limit test is the behavioural proof. |
| R5 | Unit | Run `npx vitest run tests/repository-purity.test.ts tests/repository-client-injection.test.ts`. Both must pass. |
| R6 | Unit | Run `npx vitest run tests/serializable-retry.test.ts --maxWorkers=4`; it must pass. **It must fail on the old code:** apply only the test changes onto `origin/staging`'s `lib/repositories/serializable-retry.ts` (for example `git stash` the source change, or `git show origin/staging:lib/repositories/serializable-retry.ts` into place) and rerun. The commit-time cases must fail. Restore the file afterwards. |
| R7 | Unit | Run `npx vitest run tests/orders.test.ts tests/repository-auth-rate-limit.test.ts --maxWorkers=4`; both must pass. With the old `serializable-retry.ts` and `auth-rate-limit.ts`, the two new cases must fail: placeOrder's throws instead of committing, and the rate-limit case throws instead of returning `{ allowed: false }`. |
| R8 | Integration | Check the process environment first (see above). Make a throwaway branch of the ShopLocal **staging** Neon project, since the dev branch is expired (`#1955`), and put its direct URL in a scratch env file as `DIRECT_URL`. Then run `npx tsx E:/GitRepositories/shoplocal-wt-1952/scripts/verify-serializable-retry.ts --env-file <file>` **from the main checkout** (its deployed-host refusal reads `secrets/*.vars` from the current directory), with the worktree's own `node_modules` (not a junction: see `build-notes.md`). It must exit 0. **The proof is the output line for the commit-time case:** it must show `name` `DriverAdapterError` and `cause.originalCode` `40001`, thrown by the commit. If it prints `commit-time shape NOT reproduced`, R8 is **unverified**, not passed: rerun it up to 3 times, then record the result. Delete the branch afterwards. |
| R9 | Docs | Run `grep -n "1958" docs/developer-portal/runtime-pitfalls.md CLAUDE.md`; both must match. Read the CLAUDE.md sentence: it must sit at the two-adapters bullet and name `cause.originalCode`. |
| R10 | System | After the merge, `gh run view <deploy-staging run> --json jobs` must show `e2e / suite` as success. Then query the persisted Workers Logs of `aheed-store-staging` and `afc-store-staging` over that run's window, filtering `$metadata.message` for `Unhandled request error`, and read each event's `error.cause.originalCode`. None may be `40001`. `scripts/query-worker-logs.ts --contains` can't do this, because it matches the request URL (`#1941`): use a `$metadata.message` filter. |
| R11 | Docs | Run `git diff origin/staging -- CHANGELOG.md`. It must show `#1958`. |
| R12 | Regression | Run lint, typecheck, `vitest --maxWorkers=4` and `format:check`; all must exit 0. Run `kms:validate` and `kms:check-generated` (after committing). `gh pr checks <PR>` must show all checks passing. |

## Staging checks

### SC-1: Concurrent checkouts reach Stripe

- **Covers:** #1958
- **Prerequisites:** none. The post-deploy suite runs the concurrent checkouts on every deploy.
- **Automated tests:** `tests/serializable-retry.test.ts`, `tests/orders.test.ts`, and the staging
  `e2e / suite` job

1. Open the first `deploy-staging` run after the merge on GitHub Actions and look at `e2e / suite`.
   *Expected:* success. A flaky journey 2 is a **Fail** only if R10's log check finds a `40001`
   unhandled error in the same window. A Stripe-side delay with no such error is not this bug.

## Run 1: 30 Dec 2026 (not independent)

**This run is not independent.** It ran in the same session that found the cause, wrote the spec
and built the slice, on Opus 5.5, with no `/clear`, under the owner's in-session rule. Every row
was re-run here rather than taken from the build notes.

**Pre-flight checks** (worktree `shoplocal-wt-1952` at `b6066595`, with its own `node_modules`):
- **Lint, `format:check` and `tsc --noEmit`** all exit 0.
- **`npx vitest run --maxWorkers=4`** exits 0: 584 files and 8419 tests passed, 11 skipped, with
  no failures. Build's 2 load failures (`halal-claims`) did not recur.
- **`npm run build`** exits 0, with 201 client files parsing on Safari 15.4.
- **Callers:** `graft callers isSerializationConflict` finds only `runSerializableWithRetry`
  (which `placeOrder` reaches through `withSerializableRetry`), the probe and the tests.

| Req | Result | Evidence |
|---|---|---|
| R1 | Pass | `errorCodes` exported at `serializable-retry.ts:45`, `MAX_ATTEMPTS = 3`. The `errorCodes` tests cover every case R1 lists, including `cause: null`, `cause` as a string, and non-objects. |
| R2 | Pass | `true` for `P2034`, `40001` and the commit-time shape. `false` for `P2002`, `23505`, `cause.originalCode` `23505` and `40P01`, a kind with no code, `{}`, `undefined`, `null` and a string. |
| R3 | Pass | The source diff changes only `errorCodes` and the body of `isSerializationConflict`. The test file's diff removes 0 lines. Every existing case still passes. |
| R4 | Pass | The catch calls `errorCodes` and checks the four codes. The function is otherwise unchanged (diff: one import, three lines). |
| R5 | Pass | `repository-purity` and `repository-client-injection` pass. |
| R6 | Pass | `serializable-retry.test.ts` passes. With `origin/staging`'s `serializable-retry.ts` plus a stub `errorCodes` returning `[]`, its 7 new cases fail. The source was restored. |
| R7 | Pass | `orders.test.ts` and `repository-auth-rate-limit.test.ts` pass. With the old source, both new cases fail: 9 failed and 132 passed across the three files. |
| R8 | Pass | Throwaway branch `verify-1958-20261230T150346` (`br-soft-fog-zautl3tw`, `ep-long-lake-zayfyst3`) of project `bitter-rice-10528239`, deleted afterwards; the branch list is back to `staging` only. Run from the main checkout with the worktree's script. **Output:** `name=DriverAdapterError code=undefined cause.originalCode=40001 thrown by the commit`, retry `attempts = 2`, `ALL CHECKS PASSED`, exit 0. The statement-time step still gives `P2034`. `$disconnect()` timed out after 5 s, as recorded in `#1964`. At Build, the same probe with the old check printed `FAIL … TransactionWriteConflict`, exit 1. |
| R9 | Pass | `#1958` appears in `runtime-pitfalls.md:66` and in `CLAUDE.md:86`, at the two-adapters bullet, naming `cause.originalCode`. |
| R10 | **Unverified (Ship)** | Runs after the merge to `staging`. |
| R11 | Pass | The `CHANGELOG.md` diff shows the `#1958` entry. |
| R12 | Pass locally; **CI pending (Ship)** | The local gates above pass, and `kms:validate` and `kms:check-generated` are clean. The five changed and new docs compile as MDX (`@mdx-js/mdx`). The full `kms/site-internal` Next build was not run; CI's `docs-gates` builds it. |

**Verdict:** every row that can run before the merge passes. R10 and R12's CI half run at Ship.

## Ship record: 30 Dec 2026

- **PR #1966** into `staging`, squash-merged as `b67a1859` at 15:40:56Z. CI passed `quality`
  (lint, typecheck, format and full vitest), `kms` and `docs-gates`.
- **`deploy-staging` run 52783186248** passed `quality`, `kms`, `deploy`, `deploy-afc` and
  `e2e / suite`. `/api/health` on aheed-staging, srimart-staging and staging.aheedfoodcentre.co.uk
  reports `b67a185`, with `db.ok` `true` and the reference database reachable (2 sources).
- **R10: Pass.** `e2e / suite` (15:50:17Z to 15:53:45Z) reported **19 passed, 0 flaky**.
  - Neither `aheed-store-staging` nor `afc-store-staging` logged an `Unhandled request error` in
    that window.
  - `aheed-store-staging` logged one real retry at 15:52:24Z:
    `[serializable-retry] placeOrder: attempt 1 of 3 conflicted; retrying in 103ms`. The two shops'
    checkouts collided, and the retry caught it.
- **R12 (CI half): Pass.**
- **`ErrorEvent` check** (shared-cell staging database, read-only): 0 events whose message contains
  `write conflict` or `TransactionWriteConflict` since 15:50Z.
  - All-time there are exactly two `TransactionWriteConflict` events, both on `/checkout` and both
    before the fix: 29 Dec 22:05:01Z (the `#1958` run) and 30 Dec 11:17:20Z.
  - The commit-time conflict **is** recorded as an `ErrorEvent`, which answers `#1965`. But its
    message is only `TransactionWriteConflict`, so `#1949`'s R12 filter (`'%write conflict%'`)
    could never have counted it.
