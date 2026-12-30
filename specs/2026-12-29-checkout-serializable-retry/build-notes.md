# Checkout: retry a serialization conflict instead of showing a blank page (build notes)

Written at the end of Build, **before** the Clear. This is the one artifact the Clear bets on:
the validating context is fresh and has only the spec, the artifact, and this file.

No front-matter. Like `requirements.md` and `validation.md`, this file belongs to the slice, is
not a KMS artifact, and gets no `ARTIFACT_INDEX.md` entry.

**Where it is:** worktree `E:\GitRepositories\shoplocal-wt-440`, branch
`feature/1949-checkout-retry`, from `origin/staging` at `3bb5ad1`.

**Commits:**
- `adc5462f`: the spec (Sofia)
- `0a88b7f0`: the build (Bao)
- then these notes (Diego)

## What changed and why

- **`lib/repositories/serializable-retry.ts` (new):**
  - `isSerializationConflict` returns true for `code` `P2034` or `40001`, and nothing else.
  - `runSerializableWithRetry(fn, options)`:
    - `MAX_ATTEMPTS = 3`
    - the pauses come from `pauseBefore`: 50–150 ms, then 100–300 ms
    - `sleep`, `random` and `warn` are injectable
    - any other error is re-thrown by identity
    - after the last conflict it throws `SerializationRetryExhausted`
    - each retry, and the final give-up, writes one `[serializable-retry] <label>: attempt N of 3 …`
      line
  - `withSerializableRetry(client, options)` returns `{ $transaction }`, which runs
    `client.$transaction(...sameArgs)` through the helper. An optional `onExhausted` maps exhaustion
    to the caller's own error.
- **`lib/repositories/orders.ts`, a 17-line diff:**
  - `CHECKOUT_BUSY_MESSAGE`
  - `"CHECKOUT_BUSY"` added to `CheckoutError`'s code union
  - in `placeOrder`, `const retrying = withSerializableRetry(prisma, { label: "placeOrder", onExhausted: () => new CheckoutError("CHECKOUT_BUSY", CHECKOUT_BUSY_MESSAGE) })`
  - `prisma.$transaction(` became `retrying.$transaction(`
  - the transaction body, its options (`Serializable`, 5000, 10000) and the after-commit payment
    block are untouched
- **`scripts/verify-serializable-retry.ts` (new):** the real-adapter probe (R11).
- **Tests:**
  - `tests/serializable-retry.test.ts` (new, 14 cases)
  - `tests/orders.test.ts`: a new `describe` with 2 cases (R10)
  - `tests/place-order-code-throttle.test.ts`: 1 case (R8)
  - The five affected files pass 131/131. The purity and client-injection tests pass unchanged
    (R5).

## Decisions taken during the build

- **The client form (`withSerializableRetry`) over wrapping the call.** Wrapping
  `prisma.$transaction(…)` in `runSerializableWithRetry(() => …)` made prettier re-indent the
  whole ~500-line transaction body, about 950 changed lines. Changing only the receiver keeps
  `placeOrder`'s diff to 17 lines, so a reviewer can see the body is untouched. It also matches
  R5's "takes its client as a parameter".
- **`onExhausted` instead of a `.catch` in `placeOrder`.** This is for the same reason: no
  re-indentation. The mapping to `CHECKOUT_BUSY` stays in `orders.ts`.
- **The action is unchanged.** `features/checkout/place-order.ts` already returns any
  `CheckoutError` as `{ error }`, and the R8 test proves it does so for `CHECKOUT_BUSY`.

## Deviations from the spec

- **R11 changed at Build:** the spec was corrected in `requirements.md` and `validation.md`.
  - **What happened:** the first probe used a raw-SQL scratch table. Through the real
    `PrismaNeon` WebSocket adapter, a conflict inside `$executeRawUnsafe` comes back as **`P2010`**
    ("raw query failed", with the Postgres code nested inside), so the helper rightly didn't
    accept it.
  - **Why that matters:** `placeOrder` conflicts inside model operations. The probe now makes two
    `Serializable` transactions read and update the same `VendorConfig` row through model
    operations, writing back the stored value. The real code is **`P2034`**, and the helper
    accepts it.
  - **What that proves:** this is the `#232` trap. An unrepresentative probe would have "passed"
    or "failed" for the wrong reason.
- **Where the probe ran.** The spec named `secrets/merqify-dev.vars`, but that file has no
  `DIRECT_URL`. `.env`'s dev database (`ep-withered-wildflower`) **no longer exists**: login
  failed with `28P01`, and the ShopLocal staging project now has only its `staging` branch. So
  the probe ran on a **throwaway branch** of that project, made with the project-scoped staging
  key:
  - `verify-1949-20261229T174301`, `br-wild-term-za3sr1iq`, endpoint `ep-morning-water`
  - it was deleted straight after; the branch list is back to `staging` only
  - the connection string went to a scratchpad file, was never printed, and was deleted

  The final probe output was `P2034` with `ALL CHECKS PASSED`, exit 0.

## Known-shaky areas

- **R12 is only checkable after the merge:** a post-deploy e2e run with no flaky test, and no new
  "write conflict" ErrorEvent. One clean run is evidence, not proof, because the collision is
  timing-dependent.
- **Retries make the loser slower.** Up to 2 pauses of up to 450 ms in total, plus re-running the
  transaction, all inside a server action. The transaction's own `timeout: 10000` applies to each
  attempt.
- **Exhaustion has only been unit-tested.** Three conflicts in a row can't be forced on a real
  database without a load test, which is excluded.
- **The local dev database has expired** (see above). `npm run preview` against `.env` will fail
  until the owner recreates `dev` (`env-setup.md`, "Dev database"). That's not caused by this
  slice, but it blocks local database checks.

## Staging checks

See `validation.md` → "Staging checks" (SC-1).
