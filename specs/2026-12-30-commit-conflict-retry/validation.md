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
