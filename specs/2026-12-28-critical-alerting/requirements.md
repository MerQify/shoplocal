# Critical production alerting by email (requirements / acceptance criteria)

Closes `#437`, Phase 0 slice 2 of `#1931`. Each scheduler Worker (`workers/scheduler`, one per
environment) emails one fixed owner address when:
- a host stops answering;
- the database fails;
- the error rate spikes;
- payments are refused, get stuck, or have their webhook missed;
- checkout pages or the Stripe webhook throw errors.

It sends at most one email per condition per hour, plus a resolved email for state conditions.
Read `plan.md` for why the 15-minute check is gated and why there is no new Cron Trigger.

**Terms used below:**
- *scheduler* means `workers/scheduler/src/index.ts`;
- *the alerts module* means `workers/scheduler/src/alerts.ts`;
- *the route* means `app/api/jobs/check-alerts/route.ts`;
- *the four environments* are `staging`, `production`, `afc-staging` and `afc-production` in
  `workers/scheduler/wrangler.toml`.

## Liveness endpoint

R1. `GET /api/health/live` returns HTTP 200 with a JSON body whose `status` is `"ok"` and whose
    `commit` is the deployed `GIT_COMMIT_SHA` (or `null` when unset).
    `app/api/health/live/route.ts` has no import, direct or through a local module, of `@/lib/db`,
    `@prisma/client` or `@/lib/reference`, and a test asserts this by reading the file's imports.

## Site-down check (4-minute tick)

R2. On the `*/4 * * * *` tick, the scheduler requests every URL in the environment's
    `ALERT_PROBE_URLS` var (comma-separated), each with a 10-second timeout. This happens whatever
    the warm-up decision is, and the warm-up behaviour is unchanged.
    A check fails on a network error, a timeout, a non-200 status, or a body whose `status` is not
    `"ok"`.

R3. A host is **site down** when its check has failed on 2 consecutive 4-minute ticks. The
    consecutive-failure count lives in the `JOB_SIGNALS` KV namespace under a key that names the
    host by its **hostname** (not the full URL), and no two URLs in one environment share a hostname.
    A passing check resets it. KV is written only when the count or the alert state changes,
    never on a tick where a passing host was already passing.

R4. Each of the four environments sets `ALERT_PROBE_URLS` to exactly these
    `https://<host>/api/health/live` URLs:
    - `production`: `aheed.merqify.com`, `srimart.merqify.com`;
    - `afc-production`: `www.aheedfoodcentre.co.uk`;
    - `staging`: `aheed-staging.merqify.com`, `srimart-staging.merqify.com`;
    - `afc-staging`: `staging.aheedfoodcentre.co.uk`.

## Database-backed checks (15-minute tick, gated)

R5. On the `*/15 * * * *` tick, the database-backed check runs if and only if at least one of these
    holds:
    - the existing job selection chose at least one job;
    - `decideWarmup` (the same function the 4-minute tick uses, fed the same two KV keys) returns
      `ping: true`.

    It never runs on the daily `0 3 * * *` run, which fires at the same minute as a `*/15` tick: two
    concurrent runs would race on the alert state and could send the same email twice. On a tick
    where the check does not run, the
    scheduler writes nothing to KV for alerting and makes no request to `/api/health` or the route.
    The tick's existing log line is extended to say whether the alert check ran.

R6. **Database down:**
    - the database-backed check requests `APP_BASE_URL/api/health`;
    - if the response is not HTTP 200 with `db.ok === true`, the scheduler waits 30 seconds and
      requests it once more;
    - two failures in the same run make **database down** breached, and one success makes it clear.

R7. The route accepts only `POST` with a valid `x-job-token`, using the same guard as
    `app/api/jobs/check-error-rate/route.ts`:
    - token unset: 503;
    - token missing or wrong: 401;
    - `GET`: 405.

    It reads a JSON body `{ since: <ISO-8601> }`. A missing, unparseable or future `since`, or one
    older than 24 hours, is clamped to 24 hours before the request time.

R8. The route returns HTTP 200 with JSON containing:
    - `checkedAt`: the server's time;
    - `errorRate`: `{ count, threshold, baselinePer15m, breached }`, where:
      - `count` is the number of `ErrorEvent` rows in the last 15 minutes;
      - `baselinePer15m` is the number of `ErrorEvent` rows in the last 7 days divided by 672;
      - `threshold` is `max(ceil(2 × baselinePer15m), ERROR_RATE_THRESHOLD)`;
      - `breached` comes from `evaluateErrorRate(count, …, threshold)`;
    - `paymentRefused`: the count of `PaymentBindingRefusal` rows with `createdAt >= since`;
    - `paymentStuck`: the count of `PaymentReconciliation` rows with `exhaustedAt >= since`;
    - `webhookMissed`: the count of `PaymentReconciliation` rows with `lastOutcome = CONFIRMED` and
      `lastAttemptAt >= since`;
    - `checkoutErrors`: the count of `ErrorEvent` rows with `createdAt >= since` and `path` starting
      with `/checkout` or `/api/webhooks/stripe`.

    The route sends nothing and writes nothing.
    Its queries live in `lib/repositories/` behind a `lib/alert-checks-service.ts` facade, and they
    satisfy `tests/repository-purity.test.ts` and `tests/repository-client-injection.test.ts`.
    The route reads through `getPrisma()`.

R9. After a 200 from the route, the scheduler stores the response's `checkedAt` in KV as the next
    `since`. After a non-200 or a network error, the stored `since` is unchanged, so the next run
    covers the gap, and the run writes a log line naming the status.

## Alert decisions and emails

R10. The alerts module is pure: it imports no KV, `fetch`, timer or `Date.now`.
     Given the stored state for each condition, the run's observations and `now`, it returns the
     emails to send and the KV writes and deletes to make. The scheduler only carries those out.

R11. **State conditions** are site down (one per host), database down and error rate.
     - breached with no stored alert: one `[ALERT]` email, and the alert's first and last-sent times
       are stored;
     - breached with an alert last sent 60 minutes or more before `now`: one reminder `[ALERT]` email,
       and the last-sent time is updated;
     - breached with an alert last sent less than 60 minutes before: no email;
     - clear with a stored alert: one `[RESOLVED]` email naming how long the condition lasted, and the
       stored state is deleted;
     - clear with no stored alert: nothing.

R12. **Event conditions** are payment refused, payment stuck, webhook missed and checkout errors.
     - a count of 1 or more, with no email for that condition in the last 60 minutes: one `[ALERT]`
       email with the count, and the sent time is stored;
     - a count of 1 or more within the 60 minutes: no email, and one log line saying it was suppressed;
     - a count of 0: nothing, and no resolved email is ever sent.

R13. Each email is sent through the `ALERT_EMAIL` binding with `from` = `ALERT_EMAIL_FROM`, and
     carries a plain-text body. Its subject starts with `[ALERT]` or `[RESOLVED]`, followed by
     `[STAGING] ` when `ALERT_ENVIRONMENT` is `staging`, then the condition and the host or cell.

     The body contains only:
     - the condition;
     - counts and threshold;
     - the host;
     - ISO times;
     - one staff link: `/staff/errors` for error rate and checkout errors, `/staff/payments` for the
       three payment conditions, none for site and database down.

     It never contains an `ErrorEvent` message, stack or path beyond the two fixed prefixes, nor any
     order number, name or email address. A unit test asserts that a planted message string, order
     number and email address are absent from every email the module produces.

R14. Sending never stops the run:
     - a rejected `send` is caught and logged;
     - a missing `ALERT_EMAIL` binding logs `alert email skipped: no ALERT_EMAIL binding` and still
       applies the KV state;
     - a KV read failure for alert state treats the condition as having no stored alert;
     - a KV write failure is logged and does not throw;
     - the existing jobs on the same tick still run.

## Configuration

R15. Each of the four environments in `workers/scheduler/wrangler.toml` declares:
     - `[[env.<env>.send_email]]` with `name = "ALERT_EMAIL"` and `destination_address` set to the
       owner's alert address (the same address in all four);
     - vars `ALERT_EMAIL_FROM = "no-reply@merqify.com"` and `ALERT_ENVIRONMENT`, which is `staging`
       for `staging` and `afc-staging`, and `production` for `production` and `afc-production`.

     A test parses the file and fails if any environment lacks one of these, or if two environments
     name different destination addresses.

R16. `workers/scheduler/wrangler.toml` still has exactly the three crons per environment it has
     today (`*/15 * * * *`, `0 3 * * *`, `*/4 * * * *`), and an existing or new test asserts it.

## Live proof (staging)

R17. On `staging` after `deploy-staging`, a rehearsed error-rate breach produces one `[ALERT]
     [STAGING] error rate` email at the owner address within 20 minutes:
     - `scripts/verify-alerting.ts --env-file secrets/merqify-staging.vars --apply` computes the
       current threshold with the same repository function the route uses, prints it, and inserts
       that many `ErrorEvent` rows tagged with the message `verify-437` and the path `/verify-437`.
       It writes the `error-events:last-at` marker with `curl` through the Cloudflare KV REST API
       (`PUT …/storage/kv/namespaces/<id>/values/error-events:last-at`). It uses
       `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` read from the env file only, and the token
       goes on curl's stdin, never in its arguments;
     - `--cleanup` deletes exactly those rows.

     Without `--apply` the script is a dry run that writes nothing. It refuses to run when the
     database host in the env file is a production host. It refuses when the `error-events:last-at`
     key cannot be written, rather than inserting rows that nothing will check.

R18. On `staging`, a rehearsed site-down produces:
     - one `[ALERT] [STAGING] site down` email naming the failing URL within 12 minutes of the deploy
       that introduces it;
     - one `[RESOLVED]` email within 12 minutes of restoring it.

     The rehearsal is run by `scripts/verify-alerting.ts --site-down`, then `--site-restore`, with the
     same env file and credentials as R17:
     - `--site-down` changes the deployed staging scheduler's `ALERT_PROBE_URLS` to the committed
       list with its first URL's path replaced by `/api/health/live-verify-437` (which returns 404),
       using the Workers settings API (`PATCH …/workers/scripts/<name>/settings`);
     - `--site-restore` sets it back to the committed value from `workers/scheduler/wrangler.toml`.

     Each PATCH sends every deployed binding back unchanged except `ALERT_PROBE_URLS`, and sends each
     secret as an `inherit` binding so its value is kept. After the PATCH the script reads the
     settings back. It exits non-zero if `ALERT_PROBE_URLS` doesn't hold the intended value or if any
     binding name present before is missing.

     `--site-down` refuses unless the deployed value equals the committed value. The Worker name and
     the committed value come only from the `staging` or `afc-staging` section, so no production
     Worker can be named. The `[RESOLVED]` email is possible because both URLs share one hostname
     (R3). Both changes and both email times are recorded in `validation.md`'s run record.

     *Amended at Ship, 28 Dec 2026: R17's marker and R18's deploys originally used wrangler, which
     can't reach the Cloudflare API from the dev machine (its bundled `undici` fetch fails while curl
     works). Owner's choice.*

R19. During the R17 and R18 rehearsals no second `[ALERT]` email arrives for the same condition within
     60 minutes, and Workers Logs for `aheed-scheduler-staging` show the suppression line from R12, or
     no further breach.

## Documentation

R20. `docs/developer-portal/nfr-baseline.md` gains:
     - an alerting section listing every condition of R2 to R12 with its threshold and worst-case
       time to email;
     - a post-ship sanity-check guide (steps, expected result, "Last run" line).

     `docs/developer-portal/notification-matrix.md` gains one row per email kind.
     `docs/developer-portal/env-setup.md` documents:
     - the `ALERT_EMAIL` binding, `ALERT_PROBE_URLS`, `ALERT_EMAIL_FROM` and `ALERT_ENVIRONMENT`;
     - the owner step of verifying the destination address in Email Routing in the MerQify Cloudflare
       account.

     The header comment of `workers/scheduler/wrangler.toml` no longer says KV is its only binding.

R21. No Prisma schema change and no new migration: `git diff origin/staging --name-only` lists
     nothing under `prisma/`.

R22. `CHANGELOG.md` updated (Gate 4).

R23. `lint`, `typecheck`, `npx vitest run --maxWorkers=4`, `format:check`, `build`,
     `kms:check-generated` and `kms:validate` all remain green after this slice.
