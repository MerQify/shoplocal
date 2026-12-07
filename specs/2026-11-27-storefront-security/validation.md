# Authentication and staging policy validation

Tracking issue #1769. Criteria follow `requirements.md`. This file was added at validation on
2026-12-06; the slice had shipped without one.

- [x] At most five reservations per vendor and source in a rolling minute, across simultaneous
  requests. `checkAuthRateLimit` takes a row lock on the source before counting, inside one
  `ReadCommitted` transaction on `getPrismaWs()`. Covered by `tests/repository-auth-rate-limit.test.ts`.
- [x] Email sign-in has an account backoff (ten in five minutes) across independent sources. The
  account key is an HMAC-SHA-256 of vendor and normalised email under `BETTER_AUTH_SECRET`, so no
  address is stored. The key is stable per vendor and email, and the login body stays readable for
  Better Auth (`tests/auth.test.ts`). Known and unknown accounts get the same refusal by
  construction: the limiter runs before Better Auth looks up the account and always returns
  `rateLimitRefusalResponse()`. No test asserts this directly.
- [x] Existing attempt rows are kept: no migration, and lock rows use `ipHash = "reservation-lock"`,
  which no count matches.
- [x] A unique-key race on the lock row is retried. The predicate accepts both `23505` and `P2002`
  (and `40001`/`P2034`), as required for the two Neon adapters. After three failed tries the request
  is refused, not admitted.
- [x] The script policy trial is `Content-Security-Policy-Report-Only`, matched by staging hostname
  only. The enforced site policy and staff cache controls are unchanged. Covered by
  `tests/staging-script-policy.test.ts`.
- [x] `npm run lint`, `typecheck`, `format:check`; `npx vitest run --maxWorkers=4`: 536 files /
  7598 tests passed, 9 skipped (2026-12-06, after merging `staging`).
- [ ] Concurrency against a real database through the application's adapter
  (`tests/auth-reservations.integration.test.ts`, `PrismaNeon`). It skips without
  `AUTH_LIMIT_TEST_DATABASE_URL`. `plan.md` records an earlier run on a disposable PostgreSQL 16
  database (5 of 12 source requests and 10 of 14 account requests admitted). It was not re-run at
  this validation, because no disposable Neon database exists for it.
- [ ] After the `staging` merge: a wrong-password email sign-in on a staging host returns the
  normal refusal (not 500), the sixth rapid attempt is refused, and Google sign-in still opens.
  The browser console shows report-only violations, which nothing blocks.

Validation was in the same session, not independent.
