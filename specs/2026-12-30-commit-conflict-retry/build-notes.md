# Checkout: also retry a serialization conflict raised at COMMIT (build notes)

**Where it is:** worktree `E:\GitRepositories\shoplocal-wt-1952`, branch
`feature/1958-commit-conflict-retry`, based on `origin/staging` `dc1d4d21`. Spec commit `8f8ef478`
(Sofia), build commit `cab99858` (Bao). The worktree now has its **own `node_modules`** (see
Decisions). Built on Opus 5.5 in the same session that found the cause and wrote the spec.

## What changed and why

- **`lib/repositories/serializable-retry.ts`:**
  - New exported `errorCodes(error)`. It returns `.code`, then `cause.originalCode`, each only if
    it is a string, and never throws.
  - `isSerializationConflict` now checks whether that list contains `P2034` or `40001`. Nothing
    else in the file changed: the retry loop, pauses, log lines, `SerializationRetryExhausted` and
    `withSerializableRetry`.
  - Why: under `Serializable`, a read/write-dependency conflict (write skew) can be raised at
    `COMMIT`. Prisma's commit path then throws the adapter's raw `DriverAdapterError`: no `.code`,
    with SQLSTATE in `cause.originalCode`. That escaped `#1949`'s retry on staging on 29 Dec (the
    evidence is in `plan.md`).
- **`lib/repositories/auth-rate-limit.ts`:** its catch re-throws unless `errorCodes(error)`
  contains `P2034`, `40001`, `23505` or `P2002`. It imports `errorCodes` from the sibling
  repository module. Its `ReadCommitted` isolation, 3 attempts and fail-closed result are
  unchanged.
- **Tests (9 new cases, all failing on `origin/staging`'s source, run at Build):**
  - `tests/serializable-retry.test.ts`:
    - `errorCodes` (6 cases)
    - `isSerializationConflict` at COMMIT (4 cases)
    - `runSerializableWithRetry` at COMMIT (2 cases)
    - The file's diff only adds lines (R3).
  - `tests/orders.test.ts`:
    - `conflictingPrisma` gained an optional `makeError` parameter, defaulting to the old `P2034`
      error, so existing cases are unchanged.
    - One new `placeOrder` case loses at COMMIT once, then commits; the payment session runs once.
  - `tests/repository-auth-rate-limit.test.ts`: the commit-time shape 3 times gives
    `{ allowed: false }`, with no throw.
  - Every new case uses the exact shape logged on staging.
  - The "fails on old code" run: I swapped in `origin/staging`'s `serializable-retry.ts` plus a
    stub `errorCodes` returning `[]`, and `origin/staging`'s `auth-rate-limit.ts`. 9 failed and
    132 passed. I then restored the source.
- **`scripts/verify-serializable-retry.ts`:**
  - A 4th step: write skew on the first two `VendorConfig` rows by id. T1 reads A, T2 reads B, T1
    updates B, T2 updates A (each writes back the value already stored), T1 commits, then T2
    commits.
  - A `bodyDone` flag, set after T2's last statement, tells a commit-time throw from a
    statement-time one.
  - Then the same skew with T2 inside `withSerializableRetry(prisma).$transaction`.
  - The header comment is updated.
- **Docs:**
  - `CLAUDE.md`, Database section: an "And at the same POINT" sentence, after the existing "Raise
    the error the same WAY" sentence.
  - `docs/developer-portal/runtime-pitfalls.md`: a `#1958` paragraph inside the two-adapters
    bullet, before the `#1211` constraint note.
  - `ARTIFACT_INDEX.md` and `docs.ts` regenerated.

**Real-adapter run (R8), at Build, 30 Dec 2026:**
- **Branch:** a throwaway branch of the ShopLocal staging Neon project (`bitter-rice-10528239`):
  `verify-1958-20261230T132653`, `br-shy-morning-za0zeueh`, endpoint `ep-blue-wave-zaa9m30c`.
  - It was made with `NEON_API_KEY_SHOPLOCAL_STAGING`. The key is project-scoped, so `/projects`
    returns 404; address the project id directly.
  - It was deleted straight after. The branch list is back to `staging` only.
  - Its URL went to a scratchpad file that was never printed and was deleted.
- **Run from the main checkout,** with the worktree's script path:
  `npx tsx E:/GitRepositories/shoplocal-wt-1952/scripts/verify-serializable-retry.ts --env-file <file>`.
  The script's production-host refusal reads `secrets/*.vars` relative to the current directory,
  and only the main checkout has `secrets/`.
- **Output with the fix:**
  - `Commit-time case (PrismaNeon WebSocket): name=DriverAdapterError code=undefined cause.originalCode=40001 thrown by the commit`
  - every check `PASS`, `ALL CHECKS PASSED`, exit 0
  - the statement-time step still prints `P2034`
- **Output with `origin/staging`'s `serializable-retry.ts`:**
  - the same commit-time line
  - `FAIL isSerializationConflict accepts the write-skew error`
  - `FAIL probe ran: TransactionWriteConflict`
  - exit 1
  - That is the staging bug, reproduced.

## Decisions taken during the build

- **`errorCodes` returns a list, not one code.** An error could carry both fields. A list lets
  each caller check membership without choosing a precedence that could hide a code.
- **`auth-rate-limit.ts` imports from `serializable-retry.ts`** rather than duplicating the
  reader. The repository purity and client-injection tests pass with it (R5).
- **The worktree got its own `npm ci`.** Its `node_modules` was a junction to the main checkout's,
  whose Prisma client was generated on 23 Dec from the parked `feature/multi-theme-foundation`
  branch. That client lacks `endingSoonMaxDeals` and the referral columns. The first probe run
  failed with `Invalid tx.vendorConfig.findUnique() invocation`, while unit tests passed, because
  they mock Prisma.
  - I removed the junction with `cmd /c rmdir node_modules`, which deletes only the link. The main
    checkout's `node_modules` is untouched.
  - Then `npm ci` (869 packages) and `db:generate`.
  - **Validate in this worktree,** or in another one with its own install, not through a junction.
- **`$disconnect()` is bounded to 5 s in the probe** (see Known-shaky areas). It prints
  `note: $disconnect() did not finish within 5 s; exiting anyway` when that happens, which it did
  on every run with the commit-time step.

## Deviations from the spec

- **R8: the probe's disconnect is bounded.** The spec didn't mention `$disconnect`. Without the
  bound, the script hangs after printing every result, and never exits or prints
  `ALL CHECKS PASSED`. The 5 s bound is a script-only change. The finding is tracked as `#1964`.
- **Validation row R8 was corrected at Build:** it now says to run the worktree's script from the
  main checkout (see the run above), because the refusal check needs `secrets/`. No other deviation.

## Known-shaky areas

- **`$disconnect()` hangs after a commit-time conflict (`#1964`).** The pool probably keeps that
  attempt's connection checked out. The Worker never disconnects and builds a fresh client per
  call, so shoppers aren't affected. But if the connection is really held, a retried checkout
  uses one more WebSocket per attempt, 3 at most, against the isolate's socket limit. Unproven
  either way.
- **Whether the unhandled error reached `ErrorEvent` was unknown at Build (`#1965`).** *Answered at
  Ship (30 Dec):* it did, as `ErrorEvent` message `TransactionWriteConflict` (see `validation.md`'s
  Ship record).
- **Full vitest at Build:**
  - Two full runs: 2 failed of 8430, then 1 (`halal-claims`, a 5 s timeout).
  - `halal-claims` passes alone (3 of 3).
  - The failing set moved between runs. That is the CLAUDE.md load flake, also seen at `#438`'s and
    `#1949`'s validation, in an unrelated file.
  - CI is the authority.
- **R10 is a regression check only.** The flake was intermittent, so a clean staging run doesn't
  prove the fix; R8 does.
- **Not independent:** the cause, spec and build all came from one session.
