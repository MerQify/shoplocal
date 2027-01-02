# Daily Neon usage report (build notes)

Written at the end of Build (2 Jan 2027). Worktree `E:\GitRepositories\shoplocal-wt-1969`, branch
`feature/1975-neon-usage-report`, cut from `origin/staging` at `8e0559c3`. Spec commit `bcadc384`,
build commit `85bd0bcb`. The worktree has its own `node_modules` (a real `npm ci`), and
`db:generate` was run after the schema change, so the main checkout's client is untouched.

## What changed and why

- **`lib/neon-usage.ts` (new, pure).**
  - The push payload's zod schemas (1 to 50 snapshots, strict, non-negative integers, a project-id
    regex).
  - `dayFigureBetween`, `summariseProject`, `summariseUsage` and `flagsFor` (R11, R12).
  - The rate (`NEON_COMPUTE_USD_PER_CU_HOUR = 0.106`), the thresholds, and each flag's action text
    (`FLAG_ACTION`).
- **Storage (R9).**
  - `prisma/schema.prisma`: `NeonUsageSnapshot`, with `@@unique([projectId, snapshotAt])` and
    `@@index([snapshotAt])`.
  - `prisma/migrations/20270102120000_neon_usage_snapshot/`: hand-authored, the DDL copied unchanged
    from `prisma migrate diff --from-schema-datamodel <staging schema> --to-schema-datamodel`. It is
    one `CREATE TABLE` and two indexes. `migrations:check` reports 0 problems.
- **`lib/repositories/neon-usage.ts`:** `insertNeonUsageSnapshots(prisma, rows)` does a singular
  `create` per row. A unique violation (`P2002` or `23505`, via `isUniqueViolation`) counts as
  skipped. There is also `listNeonUsageSnapshotsSince(prisma, since)`.
- **`lib/neon-usage-service.ts`:** the request-scoped facade (`recordNeonUsagePush`,
  `getNeonUsageReport`), which reads 16 days back.
- **`lib/config.ts`:** `getNeonUsageEnv()` reads `NEON_USAGE_INGEST_TOKEN` (optional).
- **`app/api/platform/neon-usage/route.ts` (R10):** the job-route pattern. 503 when the token is
  unset, 401 on a wrong token (`timingSafeEqual`), 400 on bad JSON or a bad body, 200 with
  `{ written, skipped }`. GET answers 405.
- **`components/staff/NeonUsageSection.tsx` and the Costs page (R13):** the section renders after
  "Costs". A failed read shows "unavailable", never zero. The page intro now says Neon snapshots are
  read live too.
- **`scripts/neon-usage-report.ts` (R1–R8):** the collector, with its deps injected (file reader,
  curl runner, clock, file system).
- **`scripts/neon-usage-task.ps1` (new, not named in the spec):** the wrapper the scheduled task
  runs. See the decisions below.
- **`scripts/lib/curl-json.ts`:** an optional `tokenHeader`, so the token can go in `x-job-token`
  while still passing through stdin.
- **Tests.**
  - New: `tests/neon-usage.test.ts` (figures, flags and schema), `tests/neon-usage-ingest.test.ts`
    (the route, and the repository skip with both codes), `tests/neon-usage-report.test.ts` (the
    collector, 19 cases) and `tests/neon-usage-section.test.tsx` (the render, 6 cases).
  - Changed: `tests/running-costs-page.test.tsx` mocks the new service and expects the section in
    the order list (it is live data, so it has no date/stale/CSV header). `scripts/lib/neon-migration-plan.ts`
    classifies the new model as `skip`, as `tests/neon-migration-plan.test.ts` requires.
- **Docs (R16).**
  - Operator runbook: a "Daily Neon usage report (#1975)" section (version 1.6.0).
  - `env-setup.md`: the Worker secrets row, plus two bullets under "Neon API keys" (version 1.45.0).
  - Platform admin guide: the Costs section (version 1.19.0).
  - The CHANGELOG entry.
- **Carry-forwards from the 2 Jan release** (doc changes after a merge land on the next branch):
  - the roadmap production row for PR #1978;
  - `promotion: 1978` in `releases/2027-01-02-7d72e00.md`;
  - the handoff's "Last Verified" and In-Flight entries;
  - the edge-cache runbook's production "Last run" line.

**Evidence gathered in Build** (not a substitute for Validate):

| Check | Result |
|---|---|
| `npm run lint`, `npm run typecheck`, `npm run format:check` | exit 0 |
| `npm run build` | exit 0; the route table lists `ƒ /api/platform/neon-usage` |
| `npx vitest run --maxWorkers=4`, alone | 597 files: the first run failed `neon-migration-plan` (2 tests) until the model was classified. Then that file passed 61/61, and every other file passed: 8532 tests, 0 other failures |
| `npm run migrations:check` | 109 applied verified unchanged, 1 new checked, 0 problems |
| The real collector against the two staging projects, no push | both read; `usage.csv` written with correct figures (4350 / 4393 CU-s, max 2000 milli-CU after the owner's change) |

## Decisions taken during the build

- **The ingest token is stored in the Neon key files, not the Worker vars files** (deviation below).
- **A PowerShell wrapper for the scheduled task.** `schtasks /TR` is capped at 261 characters, and
  `.gitattributes` stores every file with LF, which `.cmd` batch files can mishandle. The `.ps1`
  updates the ops checkout to `origin/main`, runs the collector, and logs to `task.log`.
  - **It runs whatever `origin/main` holds, with the production keys.** That is safe only because
    only the owner merges to `main`. The file says so.
- **The ops checkout needs no `npm ci`.** At runtime the collector imports only Node built-ins and
  two `scripts/lib` files, which also use built-ins only; the `lib/neon-usage` import is type-only.
  So `npx -y tsx@4` is enough. This avoids the private-package token that `npm ci` needs (#1880).
- **`--push` is optional.** Without it, the collector records the CSV and prints a summary, which
  made the read-only staging run possible at Build.
- **The push uses `retry: "before-send"`.** A POST that might have arrived is not resent blindly. A
  resent push is harmless anyway.
- **`suspendTimeoutSeconds` is the highest across endpoints.** Neon reports `0` for "the plan
  default", and that is stored as-is.
- **The 7-day average includes the last day**, as R11 says. So `RISING` compares the last day
  with an average it is part of. That is a little conservative, and the test at +$0.20 over $0.10
  still flags.
- **The projected month divides by at least 1 hour of elapsed time**, so a snapshot moments after
  midnight on the 1st can't project infinity.
- **Projects are sorted by month-to-date cost, highest first**, so the expensive one leads.

## Deviations from the spec

- **R6: the ingest token's file.** R6 says `secrets/merqify-staging.vars` /
  `merqify-production.vars`, with the key `NEON_USAGE_INGEST_TOKEN`. Built instead:
  `NEON_USAGE_INGEST_TOKEN_STAGING` in `neon-staging.vars` and `NEON_USAGE_INGEST_TOKEN_PRODUCTION`
  in `neon-production.vars`.
  - **Why:** `merqify-production.vars` also holds the production `DIRECT_URL`, the deploy token and
    the Stripe keys. This keeps the unattended task from ever opening it. The Neon key file is
    already owner-only.
  - **Consequence:** `--push production` requires `--include-production`, because the production
    token lives in the production key file.
  - The runbook and env-setup describe what was built. **Validate should judge this against R6's
    wording and R7's intent.**
- **R16: the runbook's ingest-token step** follows the deviation above.

## Known-shaky areas

- **R14 and R15 need the route on staging,** so they can only run after the merge to `staging`, at
  Ship:
  - the staging token has to go on `aheed-store-staging`, through the Cloudflare API with the
    staging deploy token, "inherit" keeping the other secrets;
  - `NEON_USAGE_INGEST_TOKEN_STAGING` has to go into `neon-staging.vars`;
  - R15 needs a browser sign-in as the staging platform admin, whose password the owner holds.
- **The migration must reach the staging database before the push works.** `deploy-staging`
  migrates. If the route 500s on staging, check the table exists first.
- **`npx -y tsx@4` in a checkout without `node_modules` is reasoned, not run.** Validate can prove
  it by copying `scripts/neon-usage-report.ts`, `scripts/lib/{env-file,curl-json}.ts` and
  `lib/neon-usage.ts` to an empty folder and running `--help` there.
- **`getPrisma()` in a route handler:** `getPrisma` is React-`cache`d. The other job routes use it
  the same way, so it should behave, but this is the first platform ingest route.
- **The PowerShell wrapper is untested.** The owner's first hand run (runbook setup step 4) is its
  test. Under Windows PowerShell 5.1, native stderr is piped through `ForEach-Object` into the log,
  and `$LASTEXITCODE` is read after the pipeline.
- **The rate is hard-coded** (`0.106`, read 2 Jan 2027). If Neon changes its price, the dollars
  drift until the constant is updated. CU-hours stay right.
- **Projects with several endpoints** (branches with their own computes) are summed by Neon at
  project level. Only the min/max CU are per endpoint, so a cheap branch can hide behind an
  expensive one's max.

**Deferred, filed:** `#1979`, Cloudflare bot-versus-human request counts beside the Neon figures (plan.md, "Deliberately excluded"). It is on the board at P10, Backlog.
