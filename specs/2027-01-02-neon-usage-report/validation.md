# Daily Neon usage report (validation)

> **Testing Strategy (Lean 80/20 Model)**
> Provide enough testing to give confidence without creating unnecessary or duplicate tests. Avoid testing the same behaviour multiple times at different levels unless doing so provides additional confidence.
>
> **The Main Principle:**
> - **Build:** Did we build the component correctly?
> - **Validate:** Does the feature work correctly in the real system?
> - **Release:** Is the complete system safe, reliable, and ready for users?

## Testing Areas

1. **Unit Testing**:
   - `tests/neon-usage-report.test.ts` (the collector, with doubles for the file reader, the curl runner and the clock);
   - `tests/neon-usage.test.ts` (figures and flags);
   - `tests/neon-usage-ingest.test.ts` (the route);
   - a render test for the Costs section.
2. **Integration Testing**: R14, the real collector against the two real staging projects, pushing to the real staging route and table.
3. **System / End-to-End Testing**: R15, the section in platform admin on staging, signed in.
4. **Regression & Acceptance Testing**: the full Vitest suite, the build, `migrations:check`, and the staging `e2e / suite`.
5. **Performance & Resilience Testing**: R8 (one project failing doesn't stop the others), and R10 (a repeated push adds nothing).
6. **Security & Accessibility Testing**:
   - R2 (production keys only on request), R4 (GET only to Neon) and R7 (no secret in any output);
   - R10 (503/401/400 on the ingest route);
   - R15 (platform admin only).

**Shell note:** run from Git Bash in the slice worktree. `--out` takes a scratch folder, never the repo. Read secret values into variables with `sed -n`, and never print them. Check `DIRECT_URL`/`DATABASE_URL` one at a time before any Prisma CLI command (CLAUDE.md).

---

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1  | Unit | `npx tsx scripts/neon-usage-report.ts --help` exits 0. The output names `secrets/neon-staging.vars`, `--include-production`, and both push hosts. |
| R2  | Unit | `npx vitest run --maxWorkers=4 tests/neon-usage-report.test.ts` exits 0. The file has a case without `--include-production` asserting the reader double received no path containing `neon-production.vars`, and one with it asserting it did. |
| R3  | Unit | The same file has a paired-key case, a default-id case (`SHOPLOCAL_STAGING` → `bitter-rice-10528239`), and a missing-id case that prints the variable name and skips the key. |
| R4  | Unit | A case calls the Neon request function with `POST`, `DELETE` and `GET /projects/x/branches`: each throws, and the runner double has 0 calls. |
| R5  | Unit | A case maps a recorded `/projects/<id>` and `/endpoints` response (two endpoints, 0.25–8 and 0.25–2 CU) to one snapshot with `minCuMilli` 250 and `maxCuMilli` 8000, and the other fields copied. |
| R6  | Unit | A push case asserts: `POST`, URL `https://aheed-staging.merqify.com/api/platform/neon-usage` for `--push staging`, header `x-job-token`, a body of `{ snapshots: [...] }`, and no `NEON_API_KEY_*` value in the body. A failed push (HTTP 500) exits 1 after the CSV was written. `last-push.json` holds the body. |
| R7  | Unit | A case whose runner returns an error body containing a key and the token asserts neither is in the printed output, the CSV or `last-push.json`. After R14's run, `grep -c` of each staging key and of the token in the output folder's files prints `0`. |
| R8  | Unit | A two-project case with one failing request (HTTP 500, and a `TransportError`): the other is pushed, `could not read <name>` is printed, and the exit code is 0. With both failing, the exit code is 1 and nothing is pushed. |
| R9  | Unit | Read `prisma/migrations/<new>/migration.sql`: only `CREATE TABLE "NeonUsageSnapshot"`, a `CREATE UNIQUE INDEX` on (`projectId`, `snapshotAt`) and a `CREATE INDEX` on `snapshotAt`. Its header says why it was hand-authored. `npm run migrations:check` exits 0. Before merging, compare migration names against `origin/staging` (CLAUDE.md timestamp collisions). |
| R10 | Unit | `npx vitest run --maxWorkers=4 tests/neon-usage-ingest.test.ts` exits 0, with cases for: 503 with the token unset, 401 with a wrong token, 400 for an empty list, 51 snapshots, a negative value and a missing field (each with 0 repository writes), a first write `{ written: 2, skipped: 0 }`, and a repeat `{ written: 0, skipped: 2 }`. `grep -n 'process.env' app/api/platform/neon-usage/route.ts` finds nothing. `tests/repository-purity.test.ts` and `tests/repository-client-injection.test.ts` pass. |
| R11 | Unit | `tests/neon-usage.test.ts`: (a) P 24 h before L with +3600 CU-s → 1.00 CU-h per day; (b) P in December, L on 2 Jan with `periodStart` 1 Jan → L's value scaled by the time since 1 Jan; (c) one snapshot → `not enough data`. The dollar values are rounded to 2 decimal places. |
| R12 | Unit | Same file: three cases, each crossing one threshold only (7 h awake; 8000 milli-CU; $0.30 against a $0.10 average), each with its flag present and the other two absent. A case at exactly 6 h, 2000 milli-CU and +50% gets no flags. |
| R13 | Unit | A render test of the section with fixture snapshots shows, per project, the four figures, flags with their action text, a totals row, the newest-snapshot time, the storage line, and the 14-day table. With no snapshots it shows the "hasn't reported yet" text naming the runbook section. With a 40-hour-old newest snapshot it shows the stale warning. |
| R14 | Integration | Set the staging token (the Cloudflare API with the staging deploy token, `inherit` keeping the other secrets) and add it to `secrets/merqify-staging.vars`. Then `o=$(mktemp -d)` and `npx tsx scripts/neon-usage-report.ts --push staging --out "$o"`: exit 0, response `written: 2`. Then re-send `$o/last-push.json` with `curl -sS -X POST -H "x-job-token: $t" -H 'content-type: application/json' --data @"$o/last-push.json" https://aheed-staging.merqify.com/api/platform/neon-usage` → `written: 0, skipped: 2`. Compare each project's month-to-date CU-hours on the page with `compute_time_seconds / 3600` from Neon read at the same time: within 5%. |
| R15 | E2E | In a browser, sign in on aheed-staging.merqify.com as the staging platform admin (the owner keeps the password), open `/staff/platform/costs`, and take a screenshot of "Neon usage (daily)" showing both staging projects. Signed out, `curl -sS -i https://aheed-staging.merqify.com/staff/platform/costs \| head -1` → `307`. A staging store-admin (not platform admin) session sees the page's existing refusal. |
| R16 | Unit | `grep -n 'Daily Neon usage report (#1975)' docs/developer-portal/sdd/operator-runbook.md` matches. The section contains `schtasks /Create`, `--include-production`, `--push production`, `NEON_PROJECT_ID_`, `NEON_USAGE_INGEST_TOKEN`, and `AWAKE`, `MAX_CU` and `RISING`, each with an action. `grep -n 'NEON_USAGE_INGEST_TOKEN' docs/developer-portal/env-setup.md` matches, and "Neon API keys" names `neon-usage-report`. The platform admin guide's Costs section mentions "Neon usage". Then `npm run kms:assemble:internal` and a Next build in `kms/site-internal` exit 0. |
| R17 | Unit | `git diff origin/staging...HEAD -- CHANGELOG.md` shows an entry citing `#1975`. |
| R18 | Unit | `npm run lint`, `npm run typecheck`, `npm run format:check` and `npm run build` exit 0, then, alone, `npx vitest run --maxWorkers=4` exits 0. CI on the PR is green. |

## Staging checks

### SC-1: the Neon usage section shows in platform admin

- **Covers:** #1975
- **Prerequisites:** the staging platform-admin account for aheed-staging (password from the owner), and a browser.
- **Automated tests:** `tests/neon-usage.test.ts`, `tests/neon-usage-ingest.test.ts`

1. Sign in on https://aheed-staging.merqify.com and open Platform admin → **Costs**.
   *Expected:* a "Neon usage (daily)" section lists "Shoplocal Staging" and "Aheed Food Centre Staging", each with a month-to-date figure, and shows when the newest snapshot was taken.
2. Compare the month-to-date dollars with the Neon console → Billing → Usage for those two projects.
   *Expected:* within about 10% for compute. The section says storage isn't included.
3. Sign out, then open the Costs page's address again.
   *Expected:* you're sent to the sign-in page.

### SC-2: the daily task reports production (after promotion and the owner's setup)

- **Covers:** #1975
- **Prerequisites:** the one-off setup in the operator runbook, "Daily Neon usage report (#1975)".
- **Automated tests:** `tests/neon-usage-report.test.ts`

1. Run the task once by hand (`schtasks /Run /TN "MerQify Neon usage"`), then open Platform admin → Costs on aheed.merqify.com.
   *Expected:* every project you have a key for is listed, the two production projects included, and the newest snapshot is from a minute ago.
2. The next day, open it again.
   *Expected:* each project shows a last-day figure, not "not enough data".
