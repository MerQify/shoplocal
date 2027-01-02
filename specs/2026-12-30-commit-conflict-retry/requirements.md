# Checkout: also retry a serialization conflict raised at COMMIT (requirements / acceptance criteria)

This closes `#1958`. A `Serializable` transaction that loses a serialization conflict at `COMMIT`
throws Prisma's raw `DriverAdapterError`, whose SQLSTATE `40001` is in `cause.originalCode` and not
in `code`. `#1949`'s retry didn't recognise that shape. After this change it does. The evidence and
reasoning are in `plan.md`.

**The logged shape** (from `aheed-store-staging`, 29 Dec 2026 22:05:01Z). Every test below that
uses "the commit-time shape" builds this plain object:

```ts
{
  name: "DriverAdapterError",
  message: "could not serialize access due to read/write dependencies among transactions",
  cause: {
    originalCode: "40001",
    originalMessage: "could not serialize access due to read/write dependencies among transactions",
    kind: "TransactionWriteConflict",
  },
}
```

## The check

R1. **`lib/repositories/serializable-retry.ts` exports `errorCodes(error: unknown): string[]`.**
- It returns, in this order, `error.code` if it is a string, then `error.cause.originalCode` if it
  is a string.
- It returns `[]` for a non-object, `null`, or an object with neither value.
- It never throws, including when `cause` is missing, `null` or not an object.

R2. **`isSerializationConflict(error)` returns `true` exactly when `errorCodes(error)` contains
`"P2034"` or `"40001"`.**
- It returns `true` for the commit-time shape, and still for `{ code: "P2034" }` and
  `{ code: "40001" }`.
- It returns `false` for:
  - `{ code: "P2002" }` and `{ code: "23505" }`
  - `{ cause: { originalCode: "23505" } }` and `{ cause: { originalCode: "40P01" } }`
  - `{ cause: { kind: "TransactionWriteConflict" } }` (a kind with no code)
  - `undefined`, `null`, a string, and `{}`

R3. **Nothing else in the helper changes.** `MAX_ATTEMPTS` stays `3`. The pause bounds, the
`[serializable-retry]` log lines, `SerializationRetryExhausted` and `withSerializableRetry`'s
`onExhausted` behaviour are exactly as `#1949` specified. Every existing test in
`tests/serializable-retry.test.ts` passes unchanged.

R4. **`lib/repositories/auth-rate-limit.ts` decides through `errorCodes`.** Its catch re-throws
unless `errorCodes(error)` contains one of `"P2034"`, `"40001"`, `"23505"` or `"P2002"`. Its
`ReadCommitted` isolation, attempt count and fail-closed result are unchanged.

R5. **The helper reads no request context and takes its client as a parameter.**
`tests/repository-purity.test.ts` and `tests/repository-client-injection.test.ts` pass unchanged.

## Tests (each new case fails on the code before this slice)

R6. **`tests/serializable-retry.test.ts` adds these cases:**
- `errorCodes` for: `{ code }` only, `{ cause: { originalCode } }` only, both (code first), neither,
  `cause: null`, and a non-object
- R2's new `true` and `false` cases
- `runSerializableWithRetry`: the commit-time shape on attempt 1, then success, gives 2 calls and
  one `[serializable-retry]` line
- the commit-time shape on all 3 attempts throws `SerializationRetryExhausted`

R7. **Two tests use the commit-time shape:**
- **`placeOrder`'s retry test in `tests/orders.test.ts`:** a fake transaction that throws the shape
  once and then commits gives one order, with the payment-session step run exactly once.
- **`tests/repository-auth-rate-limit.test.ts`:** a transaction that throws the shape every time
  makes `checkAuthRateLimit` return `{ allowed: false }`, the same fail-closed result as its
  existing `P2034` case, and not throw.

## The real adapter

R8. **`scripts/verify-serializable-retry.ts` adds a commit-time conflict**, keeping its existing
statement-time checks and its refusal of deployed databases (`assertNotDeployedDatabase`). On the
`PrismaNeon` WebSocket adapter, the one `placeOrder` uses through `getPrismaWs()`:
1. **It needs two `VendorConfig` rows,** A and B. If fewer exist, it exits non-zero with a message
   saying so.
2. **It runs two concurrent `Serializable` interactive transactions in write-skew order:**
   - T1 reads A and T2 reads B.
   - T1 writes B and T2 writes A. Each writes back the value already stored in `showTrustStrip`,
     so nothing changes.
   - T1 commits, then T2 commits.
3. **It prints the losing error's `name`, `code` and `cause.originalCode`,** and whether it was
   thrown by the commit or by a statement.
4. **It asserts `isSerializationConflict` accepts that error.**
5. **It causes the same write skew again,** with the losing side inside
   `withSerializableRetry(prisma).$transaction`, and asserts that side commits on a later attempt.

It exits 0 only if every assertion passed, both the existing ones and these. If Postgres raised the
conflict at a statement rather than at the commit, the script still passes R8.4 and R8.5, but prints
`commit-time shape NOT reproduced`. Validation then records the run as not proving the commit path
(see `validation.md`).

## Docs

R9. **The docs record the trap:**
- **`docs/developer-portal/runtime-pitfalls.md`** gains an entry: a serialization conflict at
  `COMMIT` arrives as `DriverAdapterError` with `cause.originalCode`, not `code`. It cites `#1958`.
- **`CLAUDE.md`'s Database section**, at the bullet on the two adapters' different `.code` values,
  gains one sentence: a conflict raised at `COMMIT` carries its SQLSTATE in `cause.originalCode`,
  and a probe must force the failure at the point the real code fails (`#1958`).

## On staging

R10. **After the merge to `staging`,** the post-deploy `e2e / suite` job succeeds. In that run's
time window, the Worker logs of `aheed-store-staging` (which serves both aheed-staging and
srimart-staging) and `afc-store-staging` have no
`Unhandled request error` event whose `error.cause.originalCode` is `"40001"`.

This checks for regressions only. It is not proof of the fix; R8 is (see `plan.md`).

## Gates

R11. **`CHANGELOG.md` has an `[Unreleased]` entry naming `#1958`** (Gate 4).

R12. **The local gates and CI pass** (Gate 3):
- `npm run lint`, `npm run typecheck`, `npx vitest run --maxWorkers=4` and
  `npm run format:check` exit 0.
- `gates` passes on the PR.
- `npm run kms:validate` and `npm run kms:check-generated` exit 0 after the docs change.
