---
id: checkout-serializable-retry-plan
title: "Checkout: retry a serialization conflict instead of showing a blank page (plan)"
audience: [dev]
type: spec
status: draft
version: "1.0.0"
updated: 2026-12-29
visibility: internal
summary: "#1949. placeOrder retries its Serializable transaction up to 3 times on a serialization conflict (P2034/40001). If every attempt conflicts, the shopper sees a 'please try again' message instead of a blank page."
tags: [checkout, orders, concurrency, phase-0]
related: [staging-e2e-suite-plan, architecture]
---

# Checkout: retry a serialization conflict instead of showing a blank page (plan)

**Goal:** two shoppers checking out at the same moment on the same cell database both get their
order. Today one of them gets a blank page. If the database keeps conflicting, the shopper sees a
clear "please try again" message instead. The staging regression suite (#440) found this, and it is
why every post-deploy run reports "1 flaky". The owner approved the approach on 29 Dec 2026 (see
#1949).

## Starting position (checked 29 Dec 2026)

- **The transaction.** `placeOrder(prisma, vendorId, input)` (`lib/repositories/orders.ts:212`) runs
  the whole order in one `prisma.$transaction(…, { isolationLevel: Serializable, maxWait: 5000,
  timeout: 10000 })`. That covers the hours checks, slot capacity, the stock reservation, the
  discount claim, the address, the order and its items, the payment row, the status event and
  clearing the cart. The Stripe Checkout Session is created **after** the commit, in the same
  function.
- **The caller.** `getOrderRepository().createOrder` (`lib/orders-service.ts:53`) calls it with
  `getPrismaWs()`, which is the `PrismaNeon` WebSocket adapter.
- **The failure.** When two transactions conflict, Postgres aborts one with SQLSTATE `40001`, which
  Prisma surfaces as `P2034`. Its message is "Transaction failed due to a write conflict or a
  deadlock. Please retry your transaction".
- **The blank page.** `features/checkout/place-order.ts:288` turns `MissingFieldError` and
  `CheckoutError` into an inline `{ error }` and re-throws everything else, so the server action
  fails and the shopper is left on a blank page.
- **Evidence:** three such ErrorEvents on the shared-cell staging database on 29 Dec, one per
  post-deploy e2e run, when Aheed and SriMart ran journey 2 together. There were none on AFC's
  single-host database.
- **Prior art.** `lib/repositories/auth-rate-limit.ts` retries a transaction 3 times on `P2034`,
  `40001`, `23505` and `P2002`. CLAUDE.md requires a check on `error.code` to accept both adapters'
  codes.

## Scope

1. **A small retry helper,** `runSerializableWithRetry`, in `lib/repositories/serializable-retry.ts`:
   - It takes the client explicitly and reads no request context, so the repository purity tests
     apply to it.
   - It runs the given transaction up to `MAX_ATTEMPTS = 3` times. A serialization conflict
     (`P2034` or `40001`) triggers another attempt after a jittered pause. Any other error is thrown
     straight away.
   - After the last conflicting attempt it throws `SerializationRetryExhausted`.
   - **The pause:** 50–150 ms before attempt 2, and 100–300 ms before attempt 3. It is injectable
     for tests.
2. **`placeOrder` uses the helper for its `$transaction` only.** The work after commit (the Stripe
   session, cancelling on a payment-provider failure) runs once, as it does today.
3. **A new `CheckoutError` code, `CHECKOUT_BUSY`.** `placeOrder` throws it when the helper is
   exhausted. The message is "Lots of people are checking out right now. Please try again — you
   haven't been charged." `features/checkout/place-order.ts` already returns any `CheckoutError` as
   `{ error }`, so it needs no change.
4. **A log line for each retry and for exhaustion.** It is one `console.warn` with a fixed prefix
   and the attempt number, and no buyer data. Workers Logs (#246) can then count how often this
   happens.
5. **A real-adapter probe, `scripts/verify-serializable-retry.ts`.** It uses the same `PrismaNeon`
   WebSocket adapter `getPrismaWs()` builds, against a **non-production** database, to cause a real
   serialization conflict between two interactive `Serializable` transactions on one row of a
   scratch table it creates and drops itself. It checks the real error's `code` is one the helper
   accepts, then runs the helper and checks the losing side succeeds on retry. Its database guard
   refuses production hosts (`scripts/lib/protected-hosts.ts`).

## Why retrying is safe

- Every attempt is a whole transaction that either commits or rolls back. A rolled-back attempt
  leaves no order, no reservation, no discount claim and no cleared cart.
- The Stripe session is created only after a successful commit, so a retry can't create two
  payment sessions.
- Double-submit protection is unchanged. A second **submit** still finds the cart already cleared
  by the first submit's committed attempt, and fails with `CART_EMPTY`.
- `Serializable` stays. It is what stops two shoppers buying the last unit, and weakening it to
  avoid conflicts would bring overselling back.

## Deliberately excluded

- **Reducing what the transaction reads and locks,** for example splitting it or using row locks.
  That is a performance redesign. Retrying is the standard response to `40001` under
  `Serializable`.
- **Retries in other transactions.** None of the other `$transaction`s in `orders.ts` use
  `Serializable`, and `auth-rate-limit.ts` already retries.
- **Changing the checkout page's layout.** The message uses the existing inline error.
- **A concurrent `placeOrder` load test with real carts.** The building blocks are proven by the
  probe, and the real-world proof is the staging suite: Aheed and SriMart check out together on one
  database on every deploy.

## Open items

None. This is Phase 0's 4th consecutive-green staging deploy candidate (#1931).
