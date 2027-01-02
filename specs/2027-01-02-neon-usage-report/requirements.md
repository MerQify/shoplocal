# Daily Neon usage report (requirements / acceptance criteria)

Closes `#1975`. Once a day, the owner's machine reads each Neon project's cumulative compute and
sends the figures (never a key) to the MerQify platform. **Platform admin → Costs** then shows daily
figures, a trend and waste flags, so the owner can see whether `#1969` cut the bot-driven bill. The
Neon keys stay on the owner's machine, because the production ones are owner-only (`env-setup.md`,
"Neon API keys"). `plan.md` carries the reasoning and the owner's decisions (2 Jan 2027: approved,
and "the report should be available on platform admin").

Terms:
- **snapshot:** one project's cumulative figures at one moment.
- **day figure:** the change in a cumulative value between two snapshots, scaled to 24 hours.
- **the rate:** `NEON_COMPUTE_USD_PER_CU_HOUR = 0.106`, exported from `lib/neon-usage.ts`, with a
  comment naming the Launch plan and the date it was read.
- **the platform cell:** the `production` Worker (aheed.merqify.com, srimart.merqify.com) and its
  database. On staging, the `staging` Worker. The AFC cell is not involved.

## The local collector

R1. `scripts/neon-usage-report.ts` exists and `npx tsx scripts/neon-usage-report.ts --help` exits 0,
    printing the usage, the key files it reads, and the push target.

R2. **Which keys it reads.** By default it reads only `secrets/neon-staging.vars`. It reads
    `secrets/neon-production.vars` only when `--include-production` is passed. `--secrets-dir <dir>`
    changes where both are looked for. A unit test asserts that, without `--include-production`, the
    production file is never opened (the file-reader double records no production path).

R3. **Which projects.** Each `NEON_API_KEY_<NAME>` is paired with `NEON_PROJECT_ID_<NAME>` from the
    same file. `SHOPLOCAL_STAGING` and `AFC_STAGING` default to `bitter-rice-10528239` and
    `damp-butterfly-04422747`. A key with no id is skipped, with one line naming the missing
    variable. A unit test covers a paired key, a default id, and a missing id.

R4. **GET only to Neon.** Every Neon request goes through one function that refuses, before sending,
    anything but `GET /projects/<id>` and `GET /projects/<id>/endpoints`. It uses
    `scripts/lib/curl-json.ts`. A unit test asserts a `POST`, a `DELETE` and another path are
    refused with no call to the runner.

R5. **What a snapshot holds.** For each project read: `snapshotAt` (now, UTC), `name`, `projectId`,
    `periodStart` (Neon's `consumption_period_start`), `computeCuSeconds` (`compute_time_seconds`),
    `activeSeconds` (`active_time_seconds`), `endpointCount`, `minCuMilli` and `maxCuMilli` (the
    lowest minimum and highest maximum across its endpoints, in thousandths of a CU, as integers),
    and `suspendTimeoutSeconds`.

R6. **Pushing.**
    - `--push staging|production` POSTs all snapshots of the run in one request to
      `https://<host>/api/platform/neon-usage`. The host is fixed per target: `aheed-staging.merqify.com`
      and `aheed.merqify.com`. No argument takes a URL.
    - The token is `NEON_USAGE_INGEST_TOKEN`, read from `secrets/merqify-staging.vars` or
      `secrets/merqify-production.vars`, and sent as the `x-job-token` header.
    - The script also appends the snapshots to `<out>/usage.csv` as a local backup, and saves the
      request body (snapshots only, no token) as `<out>/last-push.json`. `<out>` defaults to
      `%LOCALAPPDATA%\MerQify\neon-usage`, and `--out` overrides it.
    - A failed push prints the status and exits 1, after the CSV is written.
    - A unit test asserts the request's method, URL, header name and body shape, and that the body
      contains no `NEON_API_KEY_*` value.

R7. **Secrets never printed.** No output, CSV or request body contains a Neon key or the ingest
    token. Error text is printed with every configured secret value replaced by `***`. A unit test
    feeds a response body containing a key and asserts it is absent from the output.

R8. **Failure handling.** If one project's Neon request fails, that project is left out, one line
    says `could not read <name>`, and the run carries on. It exits 1 only if no project could be
    read or the push failed.

## The platform

R9. **Storage.** A new Prisma model `NeonUsageSnapshot` holds R5's fields. `snapshotAt` is
    `DateTime`, and the CU-seconds and seconds are `Int`. It has a unique key on
    (`projectId`, `snapshotAt`) and an index on `snapshotAt`. It is platform-wide data, so it has no
    `vendorId`. The migration is hand-authored and add-only (CLAUDE.md, Schema rules):
    `CREATE TABLE`, `CREATE UNIQUE INDEX` and `CREATE INDEX` only, and `npm run migrations:check`
    passes.

R10. **Ingest route.** `POST /api/platform/neon-usage`:
     - answers `503` when `NEON_USAGE_INGEST_TOKEN` is unset, and `401` when the `x-job-token`
       header doesn't match (compared with `timingSafeEqual`);
     - validates the body with zod: 1 to 50 snapshots, each with R5's fields and non-negative
       integers. Anything else gets `400`, and nothing is written;
     - writes each snapshot, skipping one whose (`projectId`, `snapshotAt`) already exists, so a
       re-sent request adds nothing;
     - answers `200` with `{ written, skipped }`.

     The token is declared in `lib/config`, never read from `process.env` directly. The write goes
     through a repository in `lib/repositories/` that takes its client as a parameter (CLAUDE.md,
     Repository layer). `tests/` covers 503, 401, 400, a first write and a repeat that is skipped.

R11. **Figures.** `lib/neon-usage.ts` (pure, no Prisma) computes, per project, from its snapshots:
     - **last day:** the latest snapshot L against the newest snapshot P at least 20 hours older,
       scaled to 24 hours. If `periodStart` differs between them, L's own values scaled by the time
       since L's `periodStart`. With no such P: `not enough data`.
     - **7-day average** of the day figures between consecutive qualifying snapshots in the last
       7 days;
     - **month to date** (L's values) and **projected month** (month to date ÷ days elapsed × days
       in the month);
     - each as CU-hours, hours awake and dollars (CU-hours × the rate, to 2 decimal places).

     A unit test covers a normal pair, a pair across a period reset, and a single snapshot.

R12. **Flags.** `lib/neon-usage.ts` marks a project:
     - `AWAKE` when its last day's hours awake exceed 6;
     - `MAX_CU` when `maxCuMilli` exceeds 2000;
     - `RISING` when the last day's dollars exceed the 7-day average by more than 50% and by more
       than $0.05.

     A unit test triggers each flag alone, and a case at exactly 6 h, 2 CU and +50% gets none.

R13. **The page.** `/staff/platform/costs` gains a section **"Neon usage (daily)"**:
     - a table with one row per project: last day, 7-day average, month to date and projected
       month (CU-h, hours awake, $), plus its flags, each with its recommended action in words;
     - a totals row, and the time of the newest snapshot;
     - a line saying storage and data transfer are not included;
     - the last 14 days per project, as a small table of daily dollars.

     With no snapshots it says the collector hasn't reported yet and names the runbook section. If
     the newest snapshot is over 36 hours old, it says so. The page's existing
     `requirePlatformAdmin`/tier guard covers it unchanged. The section reads through a service in
     `lib/` and wakes the database only when the page is opened. Verified by rendering the section
     with fixture snapshots in a test, and on staging (R15).

## Proof and documentation

R14. **Runs against staging's real projects.** With `NEON_USAGE_INGEST_TOKEN` set on the
     `aheed-store-staging` Worker and in `secrets/merqify-staging.vars`:
     - `npx tsx scripts/neon-usage-report.ts --push staging --out <temp dir>` exits 0, and the
       response says `written: 2`;
     - re-sending `<out>/last-push.json` to the same route answers `written: 0, skipped: 2`;
     - the month-to-date CU-hours shown for each staging project are within 5% of
       `compute_time_seconds / 3600` read from Neon at the same time.

R15. **Visible in platform admin on staging.** Signed in as the staging platform admin,
     `/staff/platform/costs` shows the "Neon usage (daily)" section with both staging projects and
     their month-to-date figures. Signed out, it redirects to sign-in. A store admin who isn't a
     platform admin gets the page's existing refusal.

R16. **Operator runbook and env docs.** `docs/developer-portal/sdd/operator-runbook.md` gains
     "Daily Neon usage report (#1975)". It covers:
     - the owner's one-off setup: an ops worktree on `origin/main`, the production project ids as
       `NEON_PROJECT_ID_*`, the ingest token (generated once, put in the production Worker with
       `wrangler secret put` and in `secrets/merqify-production.vars`), and a `schtasks /Create`
       command running `--include-production --push production` daily;
     - where the report is (Platform admin → Costs), each flag's meaning and recommended action (for
       `MAX_CU`: set max autoscaling to 1–2 CU);
     - how to add another project.

     `env-setup.md` names `NEON_USAGE_INGEST_TOKEN` (a Worker secret only, no GitHub secret), and
     says in "Neon API keys" that the script is the one reader of the production key file, and only
     from the owner's scheduled task. The platform admin guide's Costs section mentions the new
     table.

R17. `CHANGELOG.md` updated (Gate 4).

R18. `lint`, `typecheck`, `test` and `format:check` all remain green after this slice, and
     `npm run build` exits 0.
