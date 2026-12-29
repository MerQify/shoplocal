# Checkout: retry a serialization conflict instead of showing a blank page (requirements / acceptance criteria)

This closes `#1949`. Today, when two checkouts on one cell database collide, `placeOrder`'s
`Serializable` transaction is aborted with `P2034`/`40001` and the shopper sees a blank page. After
this change the transaction is retried up to 3 times. If every attempt conflicts, the shopper sees
a "please try again" message. The reasoning is in `plan.md`.

## The helper

R1. `lib/repositories/serializable-retry.ts` exports `runSerializableWithRetry`,
`SerializationRetryExhausted`, `MAX_ATTEMPTS` (equal to 3) and `isSerializationConflict`.

R2. `isSerializationConflict(error)` returns `true` when the error's `code` is `"P2034"` or
`"40001"`. For every other value, including `"P2002"`, `"23505"`, `undefined` and a non-object, it
returns `false`.

R3. `runSerializableWithRetry` calls the transaction function at most `MAX_ATTEMPTS` times:
- **It returns the first successful result.**
- **On a conflict** (R2), it waits a jittered pause and tries again. The pause before attempt 2 is
  between 50 and 150 ms, and before attempt 3 between 100 and 300 ms. The pause function is
  injectable.
- **On any other error,** it re-throws that same error object straight away, with no further
  attempt.
- **When the last attempt conflicts,** it throws `SerializationRetryExhausted`.

R4. **Every retry, and the final exhaustion, writes one `console.warn` line** that starts with
`[serializable-retry]` and gives the attempt number and the label passed in. It never includes
order, buyer or cart data.

R5. **The helper reads no request context and takes its client as a parameter.**
`tests/repository-purity.test.ts` and `tests/repository-client-injection.test.ts` pass unchanged.

## placeOrder

R6. **`placeOrder` runs its `Serializable` `$transaction` through `runSerializableWithRetry`.** The
isolation level, `maxWait` and `timeout` are unchanged. The after-commit block (the payment session,
and cancelling on a provider failure) is outside the retried function and runs at most once per
`placeOrder` call.

R7. **`CheckoutError`'s code union gains `"CHECKOUT_BUSY"`.** When the helper throws
`SerializationRetryExhausted`, `placeOrder` throws
`new CheckoutError("CHECKOUT_BUSY", "Lots of people are checking out right now. Please try again — you haven't been charged.")`.

R8. **`features/checkout/place-order.ts` returns that message as `{ error }`** through its existing
`CheckoutError` branch. A unit test drives the action, or its error mapping, with a `CHECKOUT_BUSY`
error and asserts the returned `{ error }` text. The action is not changed unless that test shows it
needs to be.

## Tests

R9. **`tests/serializable-retry.test.ts` covers:**
- success first time (1 call)
- a conflict then success (2 calls, one pause)
- conflicts on all 3 attempts (3 calls, `SerializationRetryExhausted`)
- a non-conflict error on attempt 1 (1 call, the same error re-thrown)
- both codes `P2034` and `40001`
- the pause bounds from R3
- the log lines from R4

R10. **A `placeOrder` test with a fake client covers two cases:**
- the transaction conflicts once and then commits: one order results, and the payment-session step
  runs exactly once
- the transaction conflicts 3 times: `CheckoutError` with code `CHECKOUT_BUSY`, and the
  payment-session step never runs

## The real adapter

R11. **`scripts/verify-serializable-retry.ts` exists.** Against a non-production database (it
refuses hosts listed by `scripts/lib/protected-hosts.ts`), using the `PrismaNeon` WebSocket adapter
that `getPrismaWs()` uses:
1. it creates a scratch table
2. it causes a real serialization conflict between two concurrent `Serializable` interactive
   transactions
3. it prints the losing error's `code` and asserts `isSerializationConflict` accepts it
4. it re-runs the losing side through `runSerializableWithRetry` and asserts it commits
5. it drops the scratch table, even after a failure

It exits 0 only if every assertion passed.

## On staging

R12. **After the merge to `staging`,** the post-deploy `e2e / suite` job passes with **no flaky
test** in its report: every test passed on its first attempt, and the summary has no `flaky` count. In the deploy run's time window, the shared-cell
staging database has **no new** `ErrorEvent` whose message contains "write conflict".

## Gates

R13. **`CHANGELOG.md` has an `[Unreleased]` entry naming `#1949`** (Gate 4).

R14. **`npm run lint`, `npm run typecheck`, `npx vitest run --maxWorkers=4` and
`npm run format:check` exit 0, and `gates` passes on the PR** (Gate 3).
