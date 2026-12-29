# Critical production alerting by email (validation)

> **Testing Strategy (Lean 80/20 Model)**
> Provide enough testing to give confidence without creating unnecessary or duplicate tests.
>
> - **Build:** the alert decisions are a pure module, so unit tests cover every branch of R10 to R14.
> - **Validate:** two rehearsals on staging (R17, R18) prove the real email path end to end.
> - **Release:** the post-ship sanity guide in `nfr-baseline.md` is re-run on production after promotion.

Run every command from the slice worktree root. Before any database-touching step, check `DIRECT_URL`
and `DATABASE_URL` one at a time (CLAUDE.md, Config & secrets), and confirm the env file's host is
staging. The owner alert address and inbox are needed for R17 to R19; ask the owner to watch the inbox
and report each email's arrival time if you cannot read it yourself.

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1  | Unit + E2E   | `npx vitest run tests/health-live.test.ts` passes, including the import assertion. After `deploy-staging`: `curl -sS -i https://aheed-staging.merqify.com/api/health/live` prints `HTTP/1.1 200` and a body with `"status":"ok"` and `"commit":"<the deployed short sha>"`. |
| R2  | Unit         | `npx vitest run tests/scheduler-alerts.test.ts`: cases for a passing check, a network error, a timeout (fake timers), a non-200, and a 200 whose `status` is not `"ok"`; and a case showing the warm-up path still calls `/api/jobs/warm-db` exactly as before when `decideWarmup` says ping. |
| R3  | Unit         | Same file: two consecutive failures breach and one does not; a pass resets; a tick where every host passes and none was failing produces zero KV writes; the KV key contains the hostname, not the path; and a test fails if two URLs in one list share a hostname. |
| R4  | Unit         | `npx vitest run tests/scheduler-alert-config.test.ts`: the parsed `ALERT_PROBE_URLS` per environment equals the R4 lists exactly. |
| R5  | Unit         | `tests/scheduler-alerts.test.ts`: the check runs when jobs were selected; runs when `decideWarmup` pings with no jobs; does **not** run on `0 3 * * *`; and does **not** run (no fetch to `/api/health` or the route, no alerting KV writes) on a `*/15` tick with no jobs and no ping. The tick log line contains the alert-check flag in both cases. |
| R6  | Unit         | Same file, with fake timers: a first failure followed by a 30-second wait and a pass means database down is clear; two failures mean breached; a 200 with `db.ok: false` counts as a failure. |
| R7  | Unit + E2E   | `npx vitest run tests/check-alerts-route.test.ts` covers 503/401/405 and `since` clamping (missing, garbage, future, older than 24 h). After `deploy-staging`: `MSYS_NO_PATHCONV=1 curl -sS -i -X POST https://aheed-staging.merqify.com/api/jobs/check-alerts \| head -1` prints `401`. |
| R8  | Integration  | `tests/check-alerts-route.test.ts` and a repository test assert the threshold formula (baseline 0 means threshold 10; 7-day count 6720 means baseline 10, threshold 20) and each count's filter, including the two path prefixes and `lastOutcome = CONFIRMED`. `npx vitest run tests/repository-purity.test.ts tests/repository-client-injection.test.ts` passes. Then run the route once against the dev database under `npm run preview` with the job token and record the JSON body in the run record. |
| R9  | Unit         | `tests/scheduler-alerts.test.ts`: a 200 stores `checkedAt` as the next `since`; a 500 and a thrown fetch leave it unchanged and log the status. |
| R10 | Unit         | `grep -nE "fetch\(|KVNamespace|setTimeout|Date\.now" workers/scheduler/src/alerts.ts` prints nothing; the module's tests call it with no mocks of globals. |
| R11 | Unit         | `tests/scheduler-alerts.test.ts`, one case per R11 branch: first breach, reminder at 60 min, nothing at 59 min, resolved with the duration, clear with no state. |
| R12 | Unit         | One case per R12 branch, including the suppression log line and no resolved email for a count dropping to 0. |
| R13 | Unit         | Subject prefixes for production and `[STAGING]`; the staff link per condition and none for site and database down; a plain-text body is always present; a planted `ErrorEvent` message `SECRET-MSG`, order number `AHE-20261228-XXXXXX` and `shopper@example.com` are absent from every email the module produces. |
| R14 | Unit         | A rejecting `send`, an absent binding (asserts the exact log line), a throwing KV `get` and a throwing KV `put`: none throws out of `scheduled`, and the existing jobs selected for that tick are still invoked. |
| R15 | Unit         | `tests/scheduler-alert-config.test.ts` passes, and fails if any of the four environments is edited to drop the binding, `destination_address`, `ALERT_EMAIL_FROM` or `ALERT_ENVIRONMENT`, or to use a second address. |
| R16 | Unit         | The same test asserts each environment's crons equal `["*/15 * * * *", "0 3 * * *", "*/4 * * * *"]`. |
| R17 | E2E (staging) | Dry run first: `npx tsx scripts/verify-alerting.ts --env-file secrets/merqify-staging.vars` prints its plan and writes nothing. Refusal check: `--env-file secrets/merqify-production.vars --apply` exits non-zero naming the production host. Then `--apply`, and record the time T. **Pass:** one `[ALERT] [STAGING] error rate` email arrives at or before T + 20 min. Then run `--cleanup` and confirm the deleted count equals the inserted count the script printed. The marker write needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in the env file. Unit: `tests/verify-alerting.test.ts` (KV URL, token on stdin only). Record T, the printed threshold, the arrival time and the email's subject in the run record. |
| R18 | Unit + E2E (staging) | `npx vitest run tests/verify-alerting.test.ts` passes. It covers: the rewritten URL list, every other binding returned unchanged, secrets sent as `inherit`, refusal when the deployed value isn't the committed one, and the read-back check failing on a missing binding. E2E: run `npx tsx scripts/verify-alerting.ts --env-file secrets/merqify-staging.vars --site-down` at time D1; it prints the new deployed value and exits 0. **Pass:** one `[ALERT] [STAGING] site down` email naming `aheed-staging.merqify.com` arrives at or before D1 + 12 min. Run `--site-restore` at D2; it prints the committed value and exits 0. **Pass:** one `[RESOLVED]` email arrives at or before D2 + 12 min. Record D1, D2, both arrival times and both script outputs. |
| R19 | E2E (staging) | For 60 minutes after each R17 and R18 alert, no second `[ALERT]` for the same condition arrives (owner or inbox confirms). Read `aheed-scheduler-staging`'s log messages over that window and record either the R12 suppression line or the absence of further breaches. `query-worker-logs.ts --contains` matches the request URL, not the message, so it can't find these lines (`#1941`). Until that lands, query the telemetry API and filter on `$metadata.message`, as the run record does. |
| R20 | Docs         | `grep -n "ALERT_EMAIL\|ALERT_PROBE_URLS" docs/developer-portal/env-setup.md`, `grep -n "Last run" docs/developer-portal/nfr-baseline.md` and the new notification-matrix rows exist. `grep -n "only binding" workers/scheduler/wrangler.toml` prints nothing. `npm run kms:assemble:internal`, then `npx next build --webpack` in `kms/site-internal`, succeeds. |
| R21 | Static       | `git diff origin/staging --name-only \| grep '^prisma/'` prints nothing. |
| R22 | Static       | `git diff origin/staging --name-only` lists `CHANGELOG.md`. |
| R23 | Gates        | `npm run lint`, `npm run typecheck`, `npm run format:check`, `npm run build`, `npm run kms:check-generated`, `npm run kms:validate` each exit 0; `npx vitest run --maxWorkers=4` run alone passes. CI on the PR is the ground truth. |

## Staging checks

Shoppers and staff see nothing new. The checks below show the alerting reached staging and that
emails really arrive. They need `deploy-staging` to have run for this branch's merge, so they run at
Ship. They are the post-deploy half of R1, R7 and R17-R19. Emails go to
`info-merqifyhub@googlegroups.com`: ask the owner to watch that inbox and report each arrival time.

### SC-1: the liveness route and the alert route are live

- **Covers:** #437 (R1, R7)
- **Prerequisites:** a terminal; `deploy-staging` green for the merge commit.
- **Automated tests:** `tests/health-live.test.ts`, `tests/check-alerts-route.test.ts`

1. For each of `aheed-staging.merqify.com`, `srimart-staging.merqify.com` and
   `staging.aheedfoodcentre.co.uk`, run `curl -sS -i https://<host>/api/health/live | head -1`, then
   the same command without `| head -1`.
   *Expected:* `HTTP/1.1 200`, and a body with `"status":"ok"` and `"commit"` equal to the deployed
   short sha. **Fail** on any other status.
2. Run `MSYS_NO_PATHCONV=1 curl -sS -i -X POST https://aheed-staging.merqify.com/api/jobs/check-alerts | head -1`.
   *Expected:* `HTTP/1.1 401 Unauthorized`. **Fail** on `503` (the token is not set) or `404` (the
   route did not deploy).

### SC-2: the scheduler ticks report the alert check

- **Covers:** #437 (R5)
- **Prerequisites:** `secrets/merqify-staging.vars` with `CLOUDFLARE_OBSERVABILITY_TOKEN`.
- **Automated tests:** `tests/scheduler-alerts.test.ts`

`query-worker-logs.ts --contains` matches the request URL, not the message, so it finds nothing
here (`#1941`). Until that lands, read the messages with a telemetry query filtered on
`$metadata.message`.

1. Read `aheed-scheduler-staging`'s messages over the last 30 minutes for `scheduler tick`.
   *Expected:* at least one line ending ` alerts=ran` or ` alerts=skipped`. **Fail** if lines still
   end at `skipped=…` with no `alerts=` (the old scheduler is still deployed).
2. Read the same messages for `alert email failed`, then for `site check failed`.
   *Expected:* no events for either.

### SC-3: an error-rate breach emails within 20 minutes (R17, R19)

- **Covers:** #437 (R17, R19)
- **Prerequisites:** as SC-2, plus `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in
  `secrets/merqify-staging.vars` (the token needs Workers KV Storage: Edit).
- **Automated tests:** `tests/scheduler-alerts.test.ts`, `tests/check-alerts-route.test.ts`

1. Run `npx tsx scripts/verify-alerting.ts --env-file secrets/merqify-staging.vars`.
   *Expected:* a staging host, the threshold, and `dry run: nothing written`.
2. Run it again with `--apply`, and note the time T and the printed threshold N.
   *Expected:* `inserted N ErrorEvent rows`.
3. *Expected:* one email `[ALERT] [STAGING] error rate: aheed-staging.merqify.com` arrives at or
   before T + 20 min. **Fail** if none arrives by then.
4. Run `--cleanup`.
   *Expected:* `deleted N ErrorEvent rows`, the same N as step 2.
5. *Expected:* within the next hour, at most one `[RESOLVED] [STAGING] error rate` email, and no
   second `[ALERT]`.

### SC-4: a site-down emails within 12 minutes, and resolves (R18, R19)

- **Covers:** #437 (R18, R19)
- **Prerequisites:** as SC-3; the token also needs Workers Scripts: Edit. No wrangler: from the
  dev machine wrangler's fetch to `api.cloudflare.com` fails, and the script uses curl instead.
- **Automated tests:** `tests/scheduler-alerts.test.ts`, `tests/verify-alerting.test.ts`

1. At time D1, run `npx tsx scripts/verify-alerting.ts --env-file secrets/merqify-staging.vars --site-down`.
   *Expected:* it prints `ALERT_PROBE_URLS now: https://aheed-staging.merqify.com/api/health/live-verify-437,…`
   and exits 0. Then one `[ALERT] [STAGING] site down: aheed-staging.merqify.com` email arrives at
   or before D1 + 12 min, and its body names `/api/health/live-verify-437` and `status 404`.
2. At time D2, run the same command with `--site-restore` in place of `--site-down`. It sets the
   committed value back.
   *Expected:* one `[RESOLVED] [STAGING] site down: aheed-staging.merqify.com` email at or before
   D2 + 12 min.

## Run record

### Run 1 — 28 Dec 2026, on `72ca8f2c` (plus this record)

**Not independent.** It ran in the same context that wrote the spec and the build, on Opus 5.5, with
no Clear: the owner's in-session rule. Every row below was re-run, not taken from the build notes.

**Verdict: PASS for every row this environment can check. R1 (E2E half), R7 (curl half) and R17-R19
are UNVERIFIED until after `deploy-staging`; they run at Ship as SC-1 to SC-4.**

| Req | Result | Evidence |
|---|---|---|
| R1 | Pass (unit); E2E unverified | `tests/health-live.test.ts` 3/3, including the transitive import walk. The live `curl` needs a staging deploy (SC-1). |
| R2 | Pass | `tests/scheduler-alerts.test.ts`: every URL checked each tick; timeout, network error, 404 and `status` not ok each fail; the warm-up ping is unchanged (`/api/jobs/warm-db` first, then the 2 checks). |
| R3 | Pass | Two failures breach and one does not; a pass resets (`delete`); a healthy tick makes 0 `put` and 0 `delete`; the key is `alert-probe-failures:<hostname>`; a repeated hostname throws. |
| R4 | Pass | `tests/scheduler-alert-config.test.ts`: the four lists match exactly. `wrangler deploy --dry-run` showed them for `staging` and `afc-production` at Build. |
| R5 | Pass, with build-notes deviation 1 | An idle tick makes no `/api/health` or route request and no KV `put`, and logs `alerts=skipped`. A selected job, or a warm-up ping, opens the gate (`alerts=ran`). Never on `0 3 * * *`, and never with `ALERT_ENVIRONMENT` unset. The extra opener (an open `db-down` or `error-rate` alert) is needed for R11's resolved email and has its own test. |
| R6 | Pass | Fake timers: fail then pass means no alert, 2 calls; two failures (200 with `db.ok: false`) send one `database down` email. |
| R7 | Pass (unit); curl unverified | `tests/check-alerts-route.test.ts`: 503, 401, 405, a valid `since` passed through, no body or bad JSON clamped to 24 h; `clampSince` handles missing, garbage, future and older than 24 h. The live 401 needs the deploy (SC-1). |
| R8 | Pass, with a substitute for the preview step | Unit: the threshold formula (0 gives 10, 6720 gives 20, 3700 gives 12) and every count's filter. Purity and client-injection tests pass. **Substitute for "route under `npm run preview` against dev":** the dev password in `.env` and `.dev.vars` is stale (`password authentication failed`), so the six queries ran through the runtime adapter (`PrismaNeonHttp`) against **staging**, read-only: `{"errorsInWindow":0,"errorsInBaseline":0,"paymentRefused":0,"paymentStuck":0,"webhookMissed":0,"checkoutErrors":0}`, threshold 10, not breached. Every filter, including the `CONFIRMED` enum and the `OR startsWith` paths, is valid against the real schema. |
| R9 | Pass | A 200 stores `checkedAt`, and the stored `since` is sent with `x-job-token`; a 500 and a thrown fetch keep `since` and log `since kept`. |
| R10 | Pass | The grep printed nothing, and the module has no `import`. |
| R11 | Pass | All five branches have tests (first breach, reminder at 60 min, nothing at 59 min, resolved after 42 minutes, clear with no state). |
| R12 | Pass | All three branches have tests, including the exact suppression line and no resolved email. |
| R13 | Pass | Subject prefixes with and without `[STAGING]`; links per condition and none for site and database down; the planted `SECRET-MSG`, `AHE-20261228-XXXXXX` and `shopper@example.com` are absent from all 5 emails. |
| R14 | Pass | A rejected `send` is logged and the state applied; no binding logs a line starting `alert email skipped: no ALERT_EMAIL binding` (with the subject appended); a throwing KV `get` counts as no stored alert; a throwing `put` is logged, `scheduled` resolves, and the selected job still ran. |
| R15 | Pass, with build-notes deviation 2 | The config test passes: binding, `destination_address`, `ALERT_EMAIL_TO` equal to it, `ALERT_EMAIL_FROM`, `ALERT_ENVIRONMENT`, one address across all four. |
| R16 | Pass | The new config test and the existing `#1491` cron test both pass. |
| R17 | **Unverified (Ship).** Dry run and refusal verified | Dry run against `merqify-staging.vars`: host `ep-damp-snow-zamr1xa5`, threshold 10, `dry run: nothing written`. `merqify-production.vars --apply`: `… is a PRODUCTION database host; refused`. **Finding: `--apply` cannot run from this machine.** `wrangler kv key get --remote` fails with "auth token has expired and could not be refreshed because the Cloudflare auth server could not be reached". The script then stops before inserting rows, which is correct behaviour, but the rehearsal needs a machine where wrangler works. |
| R18 | **Unverified (Ship)** | Needs a scheduler deploy; same wrangler limitation (SC-4 prerequisites). |
| R19 | **Unverified (Ship)** | Depends on R17 and R18. |
| R20 | Pass | Docs rows present. `only binding` is gone from `wrangler.toml`. The `kms/site-internal` `next build --webpack` passed at Build (`BUILD_ID` written); after it, `model-handoff.md` is the only assembled docs file that changed, and it has no bare `<…>` placeholders. |
| R21 | Pass | No `prisma/` paths in the diff. |
| R22 | Pass | `CHANGELOG.md` is in the diff. |
| R23 | Pass locally except one flake already on `staging`; CI is ground truth | lint 0, format 0, typecheck 0, `kms:check-generated` current, `kms:validate` 0 failing, `npm run build` 0 (`201 client file(s) parse on Safari / iOS 15.4`). `npx vitest run --maxWorkers=4` run alone: 8300 passed, 1 failed: `tests/halal-claims.test.tsx` "is absent for a vendor without Halal and HMC switched on", timed out in 5000 ms. It fails the same way (2 of 3 runs) on a `staging` tree without this slice (`shoplocal-wt-246`), so it is a flake already there on this machine, not this slice's. |

### Run 2: Ship, 28 Dec 2026, on staging after `deploy-staging` for `39958d02` (#1939)

This run used the amended R17/R18 (`c5334533`) and the curl-based script (`73a5e664`). The script
ran from the branch against the deployed staging scheduler, so it needed no deploy of its own. It
ran in the same session as the build, so it is **not independent**.

| Req | Result | Evidence |
|---|---|---|
| R1 | Pass (E2E) | `GET /api/health/live` on aheed-staging, srimart-staging and staging.aheedfoodcentre.co.uk: `{"status":"ok","commit":"39958d0"}`. `/api/health` on all three: commit `39958d0`, `db.ok` true, reference reachable, 2 sources. |
| R7 | Pass (curl) | All three hosts: GET 405, POST with no token 401, wrong token 401. |
| R8 | Pass (live) | POST with the staging token and `since` 12:00Z: 200, `{"checkedAt":"2026-12-28T13:45:07.854Z","since":"2026-12-28T12:00:00.000Z","errorRate":{"count":0,"threshold":10,"baselinePer15m":0,"breached":false},"paymentRefused":0,"paymentStuck":0,"webhookMissed":0,"checkoutErrors":0}`. |
| R5 | Pass (live) | 13:45:59Z `aheed-scheduler-staging` and 13:45:11Z `afc-scheduler-staging`: `… alerts=skipped` (no job, no warm-up window). 14:15:59Z, after the marker: `ran=/api/jobs/check-error-rate … alerts=ran`. |
| R17 | Pass (owner confirmed all four emails in the inbox, 28 Dec) | Unit: `tests/verify-alerting.test.ts` 11/11. Dry run: threshold 10, plans printed, nothing written. Production env file `--apply` refused on its host; `--env production` refused. **T = 14:11:38Z** `--apply`: marker written, `inserted 10 ErrorEvent rows at 2026-12-28T14:11:40.681Z`. **14:16:01.749Z** `alert email sent: [ALERT] [STAGING] error rate: aheed-staging.merqify.com` (T + 4 m 23 s). `--cleanup`: `deleted 10 ErrorEvent rows`. **14:31:06.891Z** `[RESOLVED] [STAGING] error rate`. |
| R18 | Pass (owner confirmed in the inbox, 28 Dec) | **D1 = 14:11:41Z** `--site-down`: `ALERT_PROBE_URLS now: https://aheed-staging.merqify.com/api/health/live-verify-437,https://srimart-staging.merqify.com/api/health/live`, read-back clean. The 14:16:00Z job still authenticated, so the inherited `JOB_INVOCATION_TOKEN` survived the PATCH. **14:16:17.133Z** `[ALERT] [STAGING] site down: aheed-staging.merqify.com` (D1 + 4 m 36 s). **D2 = 14:17:00Z** `--site-restore`: committed list back. **14:20:15.754Z** `[RESOLVED] [STAGING] site down: aheed-staging.merqify.com` (D2 + 3 m 15 s). |
| R19 | Pass to 14:31Z | No second `[ALERT]` for either condition. Both resolved before 60 minutes passed, so no reminder is possible. Read through a telemetry query on `$metadata.message`, because `query-worker-logs.ts --contains` can't match messages (`#1941`). |
| R23 (CI) | Pass on re-run | PR #1939 `quality` and `deploy-staging`'s `quality` each failed once on `tests/image-library-client.test.tsx` R4 (4.1 s `waitFor`), unrelated to this slice; both passed on re-run. Filed as `#1940`. |

Seen in the logs, not caused by this slice: at 13:44:00Z one `Handler does not export a fetch() function` 500 on `aheed-scheduler-staging.merqifyhub.workers.dev`. That was a stray GET two seconds after the deploy, and the scheduler has no fetch handler by design.

**Owner inbox check, 28 Dec 2026.** All four emails reached `info-merqifyhub@googlegroups.com` (the owner's Google Groups enquiries list), from `MerQify alerts <no-reply@merqify.com>`:
- `[ALERT] [STAGING] error rate` at 2:16 PM. Body: "10 errors in the last 15 minutes (threshold 10; 7-day baseline 0.01 per 15 minutes)", the host, the time and `/staff/errors`.
- `[RESOLVED]` error rate at 2:31 PM: "Cleared after 15 minutes."
- `[ALERT] [STAGING] site down` at 2:16 PM. Body: "…/api/health/live-verify-437 failed 2 checks in a row, 4 minutes apart (last: status 404)".
- `[RESOLVED]` site down at 2:20 PM: "Cleared after 4 minutes."

The bodies hold only counts, host, ISO times and the one staff link, with no error text or customer data, which confirms R13 on real mail. The site-down email has no staff link, as R13 requires. The only additions are Google Groups' own footer and its "via googlegroups.com" sender line.
