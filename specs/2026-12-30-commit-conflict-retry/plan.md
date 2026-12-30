---
id: commit-conflict-retry-plan
title: "Checkout: also retry a serialization conflict raised at COMMIT (plan)"
audience: [dev]
type: spec
status: draft
version: "1.0.0"
updated: 2026-12-30
visibility: internal
summary: "#1958. A Serializable checkout that loses at COMMIT throws Prisma's raw DriverAdapterError with 40001 in cause.originalCode, which #1949's retry did not recognise. The conflict check now reads both places, proven on the real WebSocket adapter."
tags: [checkout, orders, concurrency, phase-0]
related: [checkout-serializable-retry-plan, staging-e2e-suite-plan]
---

# Checkout: also retry a serialization conflict raised at COMMIT (plan)

**Goal:** a shopper whose checkout loses a serialization conflict gets the retry `#1949` promised,
wherever Postgres raises the conflict. Today a conflict raised at `COMMIT` escapes as an unhandled
error, and the shopper sees an error page instead of Stripe's payment page.

## What happened (`#1958`)

Staging's post-deploy suite (run 52621463869, 29 Dec 2026, staging `65c750b`) passed with one flaky
test: Aheed's guest checkout timed out after 60 s waiting for Stripe, then passed on retry. Staging's
persisted Worker logs (`#246`) show the cause. Aheed's checkout was submitted at 22:04:53Z. At
22:05:01Z, `aheed-store-staging` logged `Unhandled request error` for the `POST /checkout` server
action:

```
error: { name: "DriverAdapterError",
         cause: { originalCode: "40001",
                  originalMessage: "could not serialize access due to read/write dependencies among transactions",
                  kind: "TransactionWriteConflict" } }
stack: NeonTransaction.executeRaw … kr.commitTransaction … e.commitTransaction
```

SriMart's and AFC's journeys were checking out on the same shared-cell database at the same moment.
Postgres's serializable checks can abort a transaction at `COMMIT` when the conflict is a read/write
dependency, rather than at a statement. Prisma's commit path throws the adapter's own
`DriverAdapterError`, which carries no top-level `code`. The SQLSTATE is in `cause.originalCode`.

`isSerializationConflict` in `lib/repositories/serializable-retry.ts` checks only `error.code`
(`P2034` or `40001`), so it returned `false`. The error was re-thrown and no
`[serializable-retry]` line was logged. `#1949`'s real-adapter probe forced its conflict at a
statement, where two transactions update one row, and Prisma maps that to `P2034`, so the commit-time
shape was never seen. This is the `#232` lesson again, one level deeper: the probe used the right
adapter but not the right failure point.

The same code is in production since 30 Dec (`#1961`). It is rare there, because it needs two
checkouts at the same moment on one cell database.

## Scope (this slice)

- **`lib/repositories/serializable-retry.ts`**:
  - add an exported `errorCodes(error)` that returns the string codes found at `error.code` and at
    `error.cause.originalCode`
  - make `isSerializationConflict` true when either one is `P2034` or `40001`
  - change nothing else in the helper's retry, pause or logging behaviour
- **`lib/repositories/auth-rate-limit.ts`**:
  - its inline catch accepts its four codes (`P2034`, `40001`, `23505`, `P2002`) through
    `errorCodes`, so a code reported in `cause.originalCode` is handled the same way
  - its transaction is `ReadCommitted`, so a `COMMIT`-time `40001` is not expected there, but the
    two checks stay one rule instead of drifting apart
- **Tests**:
  - the exact logged shape, as a plain object with `name`, `message` and `cause`, through the
    predicate, the retry loop, `placeOrder`'s retry test and `checkAuthRateLimit`
  - each new case fails on today's code
- **`scripts/verify-serializable-retry.ts`** gains a second real conflict that aborts at `COMMIT`:
  - the write-skew pattern: two `Serializable` transactions on the `PrismaNeon` WebSocket adapter
    each read one `VendorConfig` row, then update the *other* row, writing back the value already
    stored there, so nothing changes
  - it prints the error's `name`, `code` and `cause.originalCode`, and whether the error came from
    the commit
  - it asserts the predicate accepts it, then reruns the losing side through
    `withSerializableRetry` and asserts it commits
  - the existing statement-time checks stay
- **Docs**:
  - a `runtime-pitfalls.md` entry
  - one sentence in `CLAUDE.md`'s Database section next to the existing two-adapters rule: a
    conflict at `COMMIT` reports its code in `cause.originalCode`, and a probe must force the
    failure at the point the real code fails

## Deliberately excluded

- **Changing the isolation level.** `Serializable` is what stops stock being oversold. Read Committed
  would avoid the conflict by allowing the oversell.
- **Raising the e2e timeout or the retry count.** The timeout only measured the bug. Three attempts
  stay as `#1949` set them.
- **Retrying other `DriverAdapterError` kinds**, such as deadlock `40P01` or connection errors. The
  evidence names only `40001`; other kinds need their own evidence.
- **Reporting the unhandled error to `ErrorEvent`.** It is a separate question whether an
  unhandled server-action error reaches the error log. It isn't part of this fix.
- **`#1943`** (e2e cleanup leaves saved addresses). That is unrelated.

## Why the retry is safe at COMMIT

A failed `COMMIT` under `Serializable` rolls the whole transaction back, the same as a failed
statement. Nothing from the attempt is stored. `placeOrder` creates the Stripe session only after a
successful commit, outside the retried function (`#1949` R6), so a retry can never create a second
payment session.

## Open items carried forward

- **One green staging run doesn't prove this fix.** The flake was intermittent; `#1949`'s own
  post-ship run was clean too. The real proof is the probe (R8). The staging row (R10) only checks
  that nothing regressed and that no such unhandled error appears in that run.
