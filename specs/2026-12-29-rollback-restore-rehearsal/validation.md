# Rollback and Neon restore, rehearsed and timed on staging (validation)

> **Testing strategy (lean 80/20)**
> - **Unit tests** cover each script's refusals, the version it picks and the set of requests it
>   can send, all with an injected curl runner.
> - **Real-system checks** are the rehearsal itself, against both staging cells.
> - **No browser testing is needed**, because the slice adds no UI.
> - **Production is out of scope.** No row here runs anything against production.

**Before any row that touches a database,** check `DIRECT_URL`, `DATABASE_URL` and `AFC_DIRECT_URL`
one at a time in the process environment, and print the host only (`CLAUDE.md`). The scripts read
their own vars files, but an exported variable must not be what decides the target.

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1 | Unit | Run `npx tsx scripts/worker-rollback.ts --help`, which must exit 0. Then run it with `--worker aheed-store-staging` and no mode, and again with only `--status`; both must exit non-zero. |
| R2 | Unit | Run `npx tsx scripts/worker-rollback.ts --worker aheed-store --status` and `--worker some-other --status`. Both must exit non-zero with no `curl` process started (the R14 test asserts zero runner calls). Read the script's table and confirm it matches R2's four rows exactly, and that no flag or `process.env` read changes it (`grep -n "process.env" scripts/worker-rollback.ts` finds no hits). |
| R3 | Unit | Run `grep -n "process.env" scripts/worker-rollback.ts scripts/lib/curl-json.ts`: no hits. The R14 test shows the token is passed in the runner's stdin argument, is absent from its args array, and is absent from all output. A vars file missing `CLOUDFLARE_ACCOUNT_ID` must exit non-zero with zero runner calls. |
| R4 | Unit | `scripts/lib/curl-json.ts` must exist, and both new scripts must import it. `git diff origin/staging -- scripts/query-worker-logs.ts` must be empty. A unit test shows a runner that fails twice and then succeeds is retried and returns the parsed JSON. |
| R5 | Integration | Run `npx tsx scripts/worker-rollback.ts --worker aheed-store-staging --status`. It must exit 0, and print the current and previous deployments, each version's `GIT_COMMIT_SHA`, and secret names with no values. `grep -c "napi_\|Bearer"` on the output must give 0. |
| R6 | Unit | The R14 tests must cover four cases. With deployments [current → v3, previous → v1] and versions [v3, v2, v1], it must pick v1, not v2. It must refuse when there's no previous deployment, refuse a previous deployment split across two versions, and refuse when the commits match. Each refusal must make zero POSTs, and the success case exactly one, carrying the `rollback (#438 script)` message. |
| R7 | Unit | The R14 tests must show `--forward` with an id that isn't in the versions list makes zero POSTs and exits non-zero, while a valid id makes exactly one POST with the `forward (#438 script)` message. |
| R8 | Unit + Integration | A unit test feeds health responses of an old commit, then the target commit with `db.ok: true`, and checks the result is exit 0 with both times printed. A second test gives a health response that never matches, with an injected clock, and checks the result is a non-zero exit with the "deployment made but health never confirmed" message. The live R15 run must print both times. |
| R9 | Unit | Run `npx tsx scripts/neon-restore-rehearsal.ts --help`, which must exit 0, and `--target production`, which must exit non-zero with zero runner calls. `grep -n "\-\-project\|\-\-url\|\-\-database" scripts/neon-restore-rehearsal.ts` must show no such argument being parsed. |
| R10 | Unit | Run `grep -n "neon-production.vars\|-production.vars" scripts/neon-restore-rehearsal.ts`. Hits are allowed only in the production-host refusal list, never as a key source. The R14 tests must show a URL host that isn't in the project's endpoint list, and a host taken from a production vars fixture, are each refused before any branch POST. |
| R11 | Unit + Integration | A unit test walks the step order with a fake runner, and checks the branch POST body carries `parent_timestamp` equal to the newest `Session.createdAt` minus 60 seconds, and one `read_only` endpoint. A `T` outside retention must exit non-zero with "sign in on the staging host and re-run" and no branch POST. The live R16 runs print each step. |
| R12 | Unit | The R14 tests must show that a failed proof still sends exactly one DELETE, to the branch id returned by the create, and that the full set of method and path pairs sent stays within an allowlist. The allowlist is GET on the project and endpoints, POST and GET on branches, GET on the connection URI and operations, and DELETE on `branches/<created id>`. Running `grep -n "restore\|reset\|set_as_default\|/primary" scripts/neon-restore-rehearsal.ts` must find no request path. |
| R13 | Unit + Integration | The R14 test checks no fixture key, password or URI appears in the output. In the live R16 output, `grep -c "napi_\|postgres://\|postgresql://\|password"` must give 0. |
| R14 | Unit | Run `npx vitest run tests/worker-rollback.test.ts tests/neon-restore-rehearsal.test.ts --maxWorkers=4`. Both files must run and pass, and each case named in R14 must have its own `it(...)` (check by reading the files). `grep -n "fetch(\|spawnSync" tests/worker-rollback.test.ts tests/neon-restore-rehearsal.test.ts` must find no real network calls. |
| R15 | System | Read the R17 runbook table. It must have rows for both `aheed-store-staging` and `afc-store-staging` with a date, from and to commits, and a rollback time under 15 minutes. Then run `npx tsx scripts/worker-rollback.ts --worker <each> --status` now: the version serving 100% must match the "starting version" the table records. Finally run `curl -sS https://aheed-staging.merqify.com/api/health` and `curl -sS https://staging.aheedfoodcentre.co.uk/api/health`: `commit` must be the current `origin/staging` short SHA (unless a later deploy has superseded it), and `db.ok` must be `true`. |
| R16 | System | The runbook must have a Neon table with rows for `shoplocal` and `afc`, each giving step timings, `T` and history retention. Then, for each target, load that target's key from `secrets/neon-staging.vars` without printing it, and GET `projects/<id>/branches` (with `curl --retry 3 --retry-all-errors`). The names returned must not include `rehearsal-438-`. |
| R17 | System | The runbook section must state the observed secret-names comparison and the `db.ok` result during rollback, in the past tense, as things that were seen. An entry such as "should keep secrets" fails this row. |
| R18 | Docs | Run `grep -n "^## Rollback and restore (#438)" docs/developer-portal/sdd/operator-runbook.md`, which must find exactly one hit. Then read the section and check it has all five items in R18: the four decision rows, the failed-migration path, the production owner commands for both production Workers, the tables, and a `Last run:` line. |
| R19 | Docs | Run `grep -n "neon-staging.vars\|neon-production.vars" docs/developer-portal/env-setup.md`: both files must be named, and the keys and readers described. `grep -c "napi_" docs/developer-portal/env-setup.md` must give 0. |
| R20 | Docs | Run `git diff origin/staging -- CHANGELOG.md`. It must show an `[Unreleased]` entry naming `#438`. |
| R21 | Regression | Run `npm run lint`, `npm run typecheck`, `npx vitest run --maxWorkers=4` and `npm run format:check`; all must exit 0. Then `gh pr checks <PR>` must show `gates` passing. Also run `npm run kms:validate` (0 failing) and a build of `kms/site-internal`, because the runbook and env-setup docs change. |

## Staging checks

### SC-1: Both staging shops are back on the current release after the rehearsal

- **Covers:** #438
- **Prerequisites:** none. This needs only a browser.
- **Automated tests:** `tests/worker-rollback.test.ts`, `tests/neon-restore-rehearsal.test.ts`

1. Open https://aheed-staging.merqify.com/api/health.
   *Expected:* `"status":"ok"`, `"db":{"ok":true` and a `commit` matching the latest staging
   release. **Fail** if `commit` is an older release, because that means the roll-forward didn't
   happen.
2. Open https://staging.aheedfoodcentre.co.uk/api/health.
   *Expected:* the same as step 1, for the AFC cell.
3. Open https://aheed-staging.merqify.com, add any product to the basket and open the basket.
   *Expected:* the shop and basket work normally. Nothing in this slice changes what a shopper
   sees.
