# Checkout: retry a serialization conflict instead of showing a blank page (validation)

> **Testing strategy (lean 80/20)**
> - **Unit tests** cover the helper's decisions and `placeOrder`'s use of it, with fakes.
> - **Integration** is one real-adapter probe, which proves the real error code is the one the
>   helper accepts. That is the `#232` lesson.
> - **The system check** is the staging suite itself, where two shops check out together on one
>   database on every deploy.
> - **No browser check beyond the suite is needed:** the only visible change is an existing inline
>   error with new text.

**Before any row that touches a database,** check `DIRECT_URL`, `DATABASE_URL` and `AFC_DIRECT_URL`
one at a time in the process environment, and print the host only (`CLAUDE.md`).

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1 | Unit | Run `grep -n "export" lib/repositories/serializable-retry.ts`. All four names must be exported, and `MAX_ATTEMPTS` must equal `3`. |
| R2 | Unit | `tests/serializable-retry.test.ts` must cover `P2034` → true, `40001` → true, and `P2002`, `23505`, `undefined`, `null` and a string → false. |
| R3 | Unit | The same file must assert the call counts 1, 2 and 3; that the exhausted case throws `SerializationRetryExhausted`; that a non-conflict error is re-thrown by identity after 1 call; and the pause bounds (50–150 ms, then 100–300 ms) over repeated runs with an injected random function. |
| R4 | Unit | A test with a `console.warn` spy must show one line per retry and one for exhaustion, each starting `[serializable-retry]`. A fixture buyer email must not appear in any line. |
| R5 | Unit | Run `npx vitest run tests/repository-purity.test.ts tests/repository-client-injection.test.ts`. Both must pass. |
| R6 | Unit + review | Read `placeOrder`. The `$transaction` call, with `Serializable`, `maxWait: 5000` and `timeout: 10000`, must be inside the function passed to `runSerializableWithRetry`, and the payment-session code must be after it, outside. R10's test is the behavioural proof. |
| R7 | Unit | Run `grep -n "CHECKOUT_BUSY" lib/repositories/orders.ts`. It must appear in the union and in the throw, with the exact message. |
| R8 | Unit | A test feeding a `CHECKOUT_BUSY` `CheckoutError` through the action's mapping must get `{ error: <the R7 message> }`, with no throw. |
| R9 | Unit | Run `npx vitest run tests/serializable-retry.test.ts --maxWorkers=4`. It must pass, with each listed case its own `it`. |
| R10 | Unit | The `placeOrder` retry test must pass both cases, with the payment-session stub called exactly once in the first and zero times in the second. |
| R11 | Integration | Check the process environment first (see above). Then run `npx tsx scripts/verify-serializable-retry.ts --env-file <file>` from the main checkout, where `<file>` holds a `DIRECT_URL` for a **non-deployed** database. Use `.env`'s dev branch if it still exists; otherwise make a throwaway branch of the ShopLocal staging Neon project and delete it afterwards, which is how Build ran it (see `build-notes.md`). It must exit 0 and print `P2034` (or `40001`) as the real code. |
| R12 | System | After the merge, `gh run view <deploy-staging run> --json jobs` must show `e2e / suite` as success, and its log must show every test passing with no `flaky` count in the summary. Then run a read-only count of `ErrorEvent` rows with `message ILIKE '%write conflict%'` and `createdAt` inside the run's window, on the shared-cell staging database; it must be 0. |
| R13 | Docs | Run `git diff origin/staging -- CHANGELOG.md`. It must show `#1949`. |
| R14 | Regression | Run lint, typecheck, `vitest --maxWorkers=4` and `format:check`; all must exit 0. `gh pr checks <PR>` must show all checks passing. |

## Staging checks

### SC-1: Two shops' checkouts at once no longer fail

- **Covers:** #1949
- **Prerequisites:** none. The post-deploy suite does this automatically.
- **Automated tests:** `tests/serializable-retry.test.ts`, the `placeOrder` retry test, and the
  staging `e2e / suite` job

1. Open the latest `deploy-staging` run on GitHub Actions and look at the `e2e / suite` job.
   *Expected:* success, with no "flaky" test. **Fail** if journey 2 needed a retry on Aheed or
   SriMart.
2. On `aheed-staging.merqify.com`, add an item to the basket and go through checkout to Stripe's
   page. Stop there.
   *Expected:* Stripe's payment page opens as normal. **Fail** if the page is blank.

## Run 1: 29 Dec 2026 (not independent)

**This run is not independent.** It ran in the same session that built the slice, on Opus 5.5,
with no `/clear`.

**Pre-flight checks:**
- **Lint, `format:check` and `tsc`** all exit 0.
- **`npm run build`** exits 0, with 201 client files parsing on Safari 15.4.
- **`vitest --maxWorkers=4`:** 8400 passed and 1 failed. The failure was `halal-claims`, the same
  test that failed under load at #438's validation. It passes alone, and it is unrelated.

**A false alarm that led to a real fix (`e90fd6c2`):**
- **What I suspected:** that `withSerializableRetry` called `$transaction` detached from the
  client, and so lost `this`.
- **What was actually true:** a new class-based test passed against the old code. A parenthesised
  call keeps its receiver, so there was no bug.
- **What was kept:** the explicit `.apply(client, args)` and the test, as a guard against a future
  refactor.
- **The real gap it exposed:** the probe had never run the exact path `placeOrder` takes,
  `withSerializableRetry(prisma).$transaction` on a real client. Check 3 now does.

| Req | Result | Evidence |
|-----|--------|----------|
| R1 | Pass | `MAX_ATTEMPTS = 3`, `SerializationRetryExhausted`, `isSerializationConflict` and `runSerializableWithRetry` are all exported, along with `withSerializableRetry` and `pauseBefore`. |
| R2 | Pass | Tests: `P2034` and `40001` return true; `P2002`, `23505`, a plain `Error`, `undefined`, `null` and the string `"40001"` return false. |
| R3 | Pass | Tests: 1, 2 and 3 calls; `SerializationRetryExhausted`; a non-conflict error re-thrown by identity; the pause bounds over 4 random values; `[100, 200]` with `random = 0.5`. |
| R4 | Pass | The test shows 3 lines (2 retries and 1 give-up), each starting `[serializable-retry] placeOrder: attempt`, with no buyer email. Live, the probe printed `[serializable-retry] verify-1949: attempt 1 of 3 conflicted; retrying in 50ms`. |
| R5 | Pass | The purity and client-injection tests pass unchanged. |
| R6 | Pass | `retrying.$transaction(` replaces `prisma.$transaction(`. The options (`Serializable`, 5000, 10000) are unchanged, and the payment block comes after it, outside. R10 shows the payment step runs once after a retry. |
| R7 | Pass | `"CHECKOUT_BUSY"` is in the union, and `CHECKOUT_BUSY_MESSAGE` is the exact text, thrown via `onExhausted`. |
| R8 | Pass | `tests/place-order-code-throttle.test.ts` shows the action returns `{ error: CHECKOUT_BUSY_MESSAGE }` with no redirect. |
| R9 | Pass | `tests/serializable-retry.test.ts` passes 14/14. |
| R10 | Pass | `orders.test.ts`: 1 conflict gives 2 calls, 1 order and the payment run once. 3 conflicts give `CHECKOUT_BUSY`, 0 orders and the payment run 0 times. |
| R11 | Pass | This ran on a throwaway branch of the ShopLocal staging project, `verify-1949-20261229T182149`, which was deleted afterwards; the `.env` dev branch has expired. The real adapter's code was **`P2034`**, accepted. A live conflict inside `withSerializableRetry(prisma).$transaction` was retried after 50 ms and committed on attempt 2. `ALL CHECKS PASSED`, exit 0. |
| R12 | Pass | After PR #1954 merged (`b13b6ad`), `deploy-staging` run 52587888046 passed every job. The `e2e / suite` log says **`19 passed`**, with no `flaky` and no `Retry #`. A read-only count on `ep-damp-snow` since 18:39 UTC found **0** write-conflict ErrorEvents (and 0 of any kind), against 4 earlier on 29 Dec. All three hosts are on `b13b6ad` with the database and reference database healthy. |
| R13 | Pass | The CHANGELOG diff names `#1949`. |
| R14 | Pass | Lint, typecheck, format and the tests above pass. On PR #1954, `quality`, `kms` and `docs-gates` passed. |
