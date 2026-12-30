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

## Run 1: 29 Dec 2026 (not independent)

**This run is not independent.** It ran in the same session that built the slice, on Opus 5.5,
with no `/clear` and no switch to Sonnet 5, as the owner chose for #440. Its results are a check
by the builder, not a fresh reader's verdict.

**Pre-flight checks:**
- **Lint, `format:check` and `tsc --noEmit`** all exit 0.
- **`npm run build`** exits 0, and `check-client-syntax` passes for 201 files.
- **`npx vitest run --maxWorkers=4`:** 8383 passed and 1 failed. A second full run also had 1
  failure, but in a different file: `halal-claims` on one run and `image-library-client` on the
  other. Each failing test took 4–5 s, which is the loaded-machine pattern in `CLAUDE.md`. Run on
  their own, both files pass (12/12), and the branch touches neither.

| Req | Result | Evidence |
|-----|--------|----------|
| R1 | Pass | `--help` exits 0. A missing mode and a missing `--worker` each exit 2. |
| R2 | Pass | `aheed-store` and `some-other` both exit 2, and the tests assert no runner calls. The table has exactly the four rows from R2. `process.env` appears only in two comments that say it's never read. |
| R3 | Pass | `curl-json.ts` has no `process.env`. The tests show the token is on stdin only and absent from args and output, and that a missing `CLOUDFLARE_ACCOUNT_ID` exits with zero calls. |
| R4 | Pass | Both scripts import `lib/curl-json`. `query-worker-logs.ts` has no diff. The retry test passes, and there are 4 attempts (1 plus 3 retries). |
| R5 | Pass | `--status` runs on both staging Workers and exits 0, printing the current and previous deployments, commits and secret names. The leak grep finds 0. |
| R6 | Pass | The tests cover: v1 picked, not v2; refusals for no previous deployment, a split deployment and a matching commit, each with 0 POSTs; and exactly one POST carrying the rollback message. Live rollbacks ran on 29 Dec. |
| R7 | Pass | The tests show a foreign id gives 0 POSTs and exits non-zero, and a valid id gives one POST with the forward message. Live forwards ran on 29 Dec. |
| R8 | Pass | Tests cover the poll succeeding, `db.ok` false not being accepted, and the 15-minute timeout message. The live runs printed both times (runbook table). |
| R9 | Pass | `--help` exits 0, `--target production` exits 2, and no `--project`, `--url` or `--database` argument is parsed. |
| R10 | Pass | The script never names a production vars file. The production-host refusal goes through `productionHostsUnder`. The tests show a non-project host and a production host are both refused before the POST. |
| R11 | Pass | The tests check `parent_timestamp` is the newest row minus 60 s, one `read_only` endpoint, and that a T outside the window is refused with the exact message. The live re-runs at about 15:05 UTC passed for shoplocal (11.1 s) and afc (10.3 s). This also includes the stricter "older rows present" check, which is recorded as a deviation. |
| R12 | Pass | The tests show the branch is deleted after a failed proof and after a database error, nothing is deleted when the create fails, and only allowed requests are sent. No restore, reset or default-branch path can be sent. The grep hits for those words are comments and usage text, not request paths. |
| R13 | Pass | The tests show no leaks. The grep finds 0 hits in both live re-run outputs. |
| R14 | Pass | Both test files pass 42/42, every named case has its own `it`, and no `fetch(` or `spawnSync` call appears. |
| R15 | Pass | The runbook table has both Workers, each well under 15 minutes. `--status` now shows `08f3b360` (#782) and `794ca991` (#587) at 100%, the recorded starting versions. Health on both hosts reports `33030b3`, which is `origin/staging`, with `db.ok: true`. |
| R16 | Pass | The runbook's Neon table has both targets. Branch lists now: ShopLocal has `staging` only, and AFC has `staging` only, with 0 `rehearsal-438-` branches. |
| R17 | Pass | The secret names and `db.ok` results are stated as observed facts, in the past tense, together with the old-code-on-newer-schema step. |
| R18 | Pass | There's exactly one heading, with all four decision rows, the failed-migration section, owner commands for both production Workers, the tables, and `Last run: 29 Dec 2026`. |
| R19 | Pass | Both files are named, with their keys, projects and readers, and `napi_` appears 0 times. |
| R20 | Pass | The CHANGELOG diff against `origin/staging` names `#438`. |
| R21 | Pass | Lint, typecheck, tests (see the pre-flight above), `format:check`, `kms:validate` (0 failing) and the `kms/site-internal` build all pass. **CI at Ship:** on PR #1951, `quality`, `kms` and `docs-gates` passed. The post-merge `deploy-staging` run 52550842288 passed every job, including `e2e / suite`. |
