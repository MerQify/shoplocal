# Critical production alerting by email (build notes)

Written at the end of Build (28 Dec 2026), **before** the Clear. Worktree
`E:\GitRepositories\shoplocal-wt-437`, branch `feature/437-critical-alerting`, rebased onto
`origin/staging` at `fc0b4a41`. Commits: spec `1ad654fd`, build `00d4464f`, then this
build-notes commit. Board: `#437` In Progress.

The worktree has its **own** `node_modules` (`npm ci` plus `db:generate`). The main checkout's
generated Prisma client is from an older schema, so a junction made typecheck report 82 unrelated
errors. `kms/site-internal/node_modules` **is** a junction to the `#246` worktree's copy: `rmdir`
it before removing either worktree.

## What changed and why

- **`app/api/health/live/route.ts`** (R1): `GET` returns `{ status: "ok", commit }`. Its only
  import is `@/lib/config`. `tests/health-live.test.ts` walks imports transitively (`@/` and
  relative) and fails on `@/lib/db`, `@prisma/client` or `@/lib/reference`.
- **`workers/scheduler/src/alerts.ts`** (R10-R13): pure decisions, no imports at all, so the
  no-I/O rule is easy to check.
  - `decideAlerts` turns `{ now, ctx, observations, stored }` into
    `{ emails, puts, deletes, logs }`.
  - Helpers: `nextProbeFailures`, `parseProbeUrls` (throws on a repeated hostname),
    `parseStoredAlert`, `parseFindings` (validates the route body field by field and drops
    anything extra, which is how a planted `message` or `orderNumber` can never reach an email),
    and the observation builders.
  - KV keys: `alert:<condition>` (`{ firstAt, lastSentAt }`), `alert-probe-failures:<hostname>`,
    `alert-check:since`.
- **`workers/scheduler/src/index.ts`**:
  - **4-minute tick** (`*/4`, R2-R3): after the unchanged warm-up decision, `runSiteChecks` runs.
    Each URL is fetched with `AbortSignal.timeout(10s)`; the counter is read, then written or
    deleted only on change; the result goes through `decideAlerts` and then `applyDecision`.
  - **15-minute tick** (R5-R9): `alertCheckIsDue` is decided **before** the tick log line, so the
    line can carry `alerts=ran|skipped`. The jobs run first, then `runAlertChecks`:
    - `/api/health`, and if that fails, `sleep(30s)` and one retry;
    - POST `/api/jobs/check-alerts` with `{ since }` taken from KV;
    - the decision is applied, and the next `since` is stored only after a 200.
  - Both new paths are wrapped in try/catch, so they can never fail the tick.
- **App side** (R7, R8):
  - `lib/alert-checks.ts` (pure): `clampSince`, `errorRateThreshold`, `CHECKOUT_PATH_PREFIXES`,
    and the baseline of 672 windows;
  - `lib/repositories/alert-checks.ts`: `countAlertSignals(prisma, …)`, six `count`s in parallel;
  - `lib/alert-checks-service.ts`: the facade, using `getPrisma()` constructed fresh per call;
  - `app/api/jobs/check-alerts/route.ts`: the same guard as the other job routes.
- **`workers/scheduler/wrangler.toml`** (R4, R15, R16): all four environments get the vars and a
  `[[env.<env>.send_email]]` with `name = "ALERT_EMAIL"` and
  `destination_address = "info-merqifyhub@googlegroups.com"` (the owner's choice on 28 Dec; already
  a verified Email Routing destination, `#1399`). `wrangler deploy --dry-run` lists the binding for
  `staging` and `afc-production`. The crons are unchanged.
- **`scripts/verify-alerting.ts`** (R17): a dry run by default; `--apply` and `--cleanup`.
  - It looks for the production var files **beside the given env file**, so a run from a
    worktree, which has no `secrets/`, still checks the target.
  - The dry run against `secrets/merqify-staging.vars` printed host `ep-damp-snow-zamr1xa5`,
    0 errors in 7 days, threshold 10 and namespace `20aab8de…`.
  - `--env-file …/merqify-production.vars --apply` printed `… is a PRODUCTION database host;
    refused`.
- **Docs:**
  - `nfr-baseline.md`: "Alerting (#437)", with the condition table and the sanity guide ("Last
    run: not yet run");
  - `notification-matrix.md`: rows 18-19, the guard, where it goes, and the code map;
  - `env-setup.md`: "Critical alerting (`#437`)", with the settings table, the owner step and the KV
    keys;
  - `wrangler.toml` header;
  - `docs/model-handoff.md`: the Phase 0 entry.
- **`CHANGELOG.md`**: Gate 4 entry.
- **Issues filed:** `#1937` (database saturation and dead-letter-queue alerts, Phase 4) and `#1938`
  (Stripe webhook signature failures). Both are on the board as Backlog, phase P10.

## Decisions taken during the build

- **Alerting is off unless `ALERT_ENVIRONMENT` is set.** `alertCheckIsDue` returns false first
  thing without it. This keeps the local base config, and every existing `tests/scheduler.test.ts`
  case, exactly as before: the only change those tests saw is ` alerts=skipped` on the tick line.
  The site check is likewise off without `ALERT_PROBE_URLS`.
- **The gate opens in this order:** not the daily cron, then jobs selected, then `decideWarmup` ping,
  then an open `db-down` or `error-rate` alert. The two extra KV reads happen only on ticks with no
  jobs.
- **The email is sent with `to: ALERT_EMAIL_TO`** (a var equal to `destination_address`), not with
  `to` omitted. Cloudflare's docs say an omitted `to` falls back to the configured address, but the
  binding type here (`lib/email/types.ts` shape) requires it, and an explicit value is less magic.
- **Sender** is `{ name: "MerQify alerts", email: ALERT_EMAIL_FROM }`.
- **Every email has both a text part and an `html` part** (`<pre>` of the escaped text), because the
  binding's `send()` type requires `html`.
- **Subject format:** `[ALERT] [STAGING] <label>: <where>`, where `<where>` is the hostname for site
  down and the `APP_BASE_URL` hostname for every other condition.
- **The `since` cursor is stored only after a 200** with a valid body. While the route is failing,
  every run therefore looks back to the same point, clamped to 24 hours by the route.
- **A failing route doesn't block database-down detection:** that check runs first, and from the
  scheduler.
- **`countAlertSignals` is allowlisted** in `tests/repository-vendor-scoping.test.ts` as a deliberate
  cell-wide exception, with its reason, and recorded in `specs/decisions/ADR-004-multi-tenancy.md`
  (the paragraph listing the allowlisted functions). The test requires both. Counts only; its only
  caller is token-gated.

## Deviations from the spec

1. **R5's "if and only if" gains a third opener: an open `db-down` or `error-rate` alert.**
   - *Why:* without it, R11's `[RESOLVED]` email for error rate could never be sent. Once errors
     stop, the error marker ages out after 20 minutes, no job is selected, and the gate stays shut
     until some unrelated job or warm-up window opens it.
   - *Cost:* two KV reads on a jobless tick, and a database wake every 15 minutes, only while one of
     those alerts is open.
   - *Proof:* `tests/scheduler-alerts.test.ts` "an open error-rate alert opens it, so the resolved
     email can go".
2. **R15 lists the binding plus `ALERT_EMAIL_FROM` and `ALERT_ENVIRONMENT`; the build also adds
   `ALERT_EMAIL_TO`.** It must equal `destination_address`, and
   `tests/scheduler-alert-config.test.ts` asserts that.
3. **R5 adds a precondition:** nothing alert-related runs where `ALERT_ENVIRONMENT` is unset
   (Decisions, first bullet). All four deployed environments set it.
4. **The route's body also carries `since`** (the clamped value it counted from), so the email can
   say "since …". R8 lists the fields it must contain and doesn't forbid more.
5. **`validation.md` was edited at Build:**
   - R19's log step now names the real `query-worker-logs.ts` flags
     (`--service … --since 60m --contains "alert"`);
   - nothing else changed.
6. **`scripts/verify-alerting.ts` takes `--env staging|afc-staging`** (default `staging`) to pick
   the KV namespace from `workers/scheduler/wrangler.toml`. Any other value is refused. R17's
   command uses the default.

## Known-shaky areas

- **The first real email has not been sent.** The binding with `destination_address`, Email
  Service accepting `no-reply@merqify.com` as the sender from the **scheduler** Worker (only the app
  Workers have sent from it before), and Gmail and Google Groups delivery are all unproven until
  R17 and R18 run on staging. A failure shows as `alert email failed: <subject>: <message>` in
  `aheed-scheduler-staging`'s Workers Logs. Look there first. A missing destination verification or
  a sender-domain refusal would surface the same way.
- **R1's E2E row, R7's curl row and R17-R19 need the branch deployed to staging.** Nothing deploys
  a feature branch. They are therefore Ship-stage checks, run after the `staging` merge and
  `deploy-staging`, the same as `#246`'s post-deploy rows. Record them as such rather than as a
  Gate 3 failure.
- **R18's 404 URL** (`/api/health/live-verify-437`) is served by Next's not-found handling, which may
  render the app layout and so touch the database. It's harmless for a 12-minute rehearsal, but it
  means that URL isn't database-free.
- **KV is eventually consistent.** Two scheduler runs in different locations could each read "no
  stored alert" within about 60 s and both send. Cron invocations are effectively serial per
  environment, and the `0 3 * * *` run is excluded for this reason, but a duplicate email is
  possible in principle. Treat a rare duplicate as tolerable.
- **The 4-minute and 15-minute ticks fire together once an hour, at :00.** The two runs touch
  different keys: site-down counters and alerts versus `db-down`, `error-rate`, the event
  conditions and `alert-check:since`. There's no shared key, so no race.
- **Full local suite: green except load flakes.**
  - Two full runs of `npx vitest run --maxWorkers=4` alone failed 2 and then 4 tests from a moving
    set: `company-name` (30.8 s), `verify-classname-parity` (32.3 s), `halal-claims` (5.3 s, a
    5000 ms timeout).
  - One real failure, `repository-vendor-scoping` (36 ms), was the allowlist above and is fixed.
  - Re-run alone, `company-name` and `verify-classname-parity` passed. `halal-claims` failed once
    in three runs on the unchanged tree and passed with this slice's changes stashed. None of the
    three touches anything this slice changed.
  - CI is ground truth.
- **Gates run locally on `d0dc4b6d` before the rebase:**
  - `lint` 0, `typecheck` 0, `format:check` green;
  - `npm run build` 0 (both routes listed; `check-client-syntax: 201 client file(s) parse on
    Safari / iOS 15.4`);
  - `kms:validate` with 0 failing; `kms:check-generated` current after commit;
  - the `kms/site-internal` `next build --webpack` finished (`BUILD_ID` written).

  After the rebase, only the generated index files and `nfr-baseline.md`'s front-matter date
  changed. `nfr-baseline.md` briefly held a conflict marker, fixed in the build-notes commit.
