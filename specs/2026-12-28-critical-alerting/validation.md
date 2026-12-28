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
| R17 | E2E (staging) | Dry run first: `npx tsx scripts/verify-alerting.ts --env-file secrets/merqify-staging.vars` prints its plan and writes nothing. Refusal check: `--env-file secrets/merqify-production.vars --apply` exits non-zero naming the production host. Then `--apply`, and record the time T. **Pass:** one `[ALERT] [STAGING] error rate` email arrives at or before T + 20 min. Then run `--cleanup` and confirm the deleted count equals the inserted count the script printed. The `wrangler kv key put` step needs a local `wrangler login` to the MerQify account. Record T, the printed threshold, the arrival time and the email's subject in the run record. |
| R18 | E2E (staging) | Deploy with the bad-URL override from R18 at time D1. **Pass:** one `[ALERT] [STAGING] site down` email naming `aheed-staging.merqify.com` arrives at or before D1 + 12 min. Redeploy the committed config at D2. **Pass:** one `[RESOLVED]` email arrives at or before D2 + 12 min. Record D1, D2, both arrival times and both deploy outputs. |
| R19 | E2E (staging) | For 60 minutes after each R17 and R18 alert, no second `[ALERT]` for the same condition arrives (owner or inbox confirms). Run `npx tsx scripts/query-worker-logs.ts --env-file secrets/merqify-staging.vars --service aheed-scheduler-staging --since 60m --contains "alert"` over that window, and record either the R12 suppression line or the absence of further breaches. |
| R20 | Docs         | `grep -n "ALERT_EMAIL\|ALERT_PROBE_URLS" docs/developer-portal/env-setup.md`, `grep -n "Last run" docs/developer-portal/nfr-baseline.md` and the new notification-matrix rows exist. `grep -n "only binding" workers/scheduler/wrangler.toml` prints nothing. `npm run kms:assemble:internal`, then `npx next build --webpack` in `kms/site-internal`, succeeds. |
| R21 | Static       | `git diff origin/staging --name-only \| grep '^prisma/'` prints nothing. |
| R22 | Static       | `git diff origin/staging --name-only` lists `CHANGELOG.md`. |
| R23 | Gates        | `npm run lint`, `npm run typecheck`, `npm run format:check`, `npm run build`, `npm run kms:check-generated`, `npm run kms:validate` each exit 0; `npx vitest run --maxWorkers=4` run alone passes. CI on the PR is the ground truth. |

## Run record

_Filled in by `/validate`._
