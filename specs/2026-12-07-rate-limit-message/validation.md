# Rate-limit refusal message validation

Tracking issue #1808. Criteria follow `requirements.md`.

- [x] A refused request returns `429` with `message` equal to `RATE_LIMIT_REFUSAL_MESSAGE`, a
  message that does not mention the password, and `Retry-After: 60`
  (`tests/auth.test.ts`, "tells the person to wait").
- [x] "No store" and "limit reached" responses are identical in status, headers and body
  (`tests/auth.test.ts`, "returns the identical response").
- [x] `npm run lint`, `typecheck`, `format:check`; `npx vitest run --maxWorkers=4` passes.

## Staging checks

Pilot of the release-notes standard (MerQify/standards#3). Run after the `staging` merge.

Prerequisites: a private browser window, a timer, and the aheed-staging demo customer account
(password `DEMO_ACCOUNT_PASSWORD` in `secrets/merqify-staging.vars`, from the owner).

1. Open https://aheed-staging.merqify.com/login. Make 5 sign-in attempts within one minute with a
   made-up email such as `release-check@example.com` and any password.
   *Expected:* each shows the normal wrong-details message.
2. Within the same minute, sign in with the demo customer's **correct** email and password.
   *Expected:* not signed in, and the message reads **"Too many attempts. Please wait a minute and
   try again."** Fail if it mentions the email or password.
3. Wait 70 seconds and sign in again with the correct details.
   *Expected:* signed in.
