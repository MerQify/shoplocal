# Add-only migration check (validation)

> **Testing Strategy (Lean 80/20 Model)**
> Provide enough testing to give confidence without creating unnecessary or duplicate tests. Avoid testing the same behaviour multiple times at different levels unless doing so provides additional confidence.
> 
> **The Main Principle:**
> - **Build:** Did we build the component correctly?
> - **Validate:** Does the feature work correctly in the real system?
> - **Release:** Is the complete system safe, reliable, and ready for users?

## Testing Areas

Every feature should have appropriate **Unit** and **Integration** testing, followed by relevant validation testing. Broader testing mainly happens before release. However, testing is risk-based: features involving auth, payments, UI changes, performance-sensitive APIs, databases, or external dependencies require additional relevant testing earlier.

1. **Unit Testing**
   - *When needed:* Every feature.
   - *Purpose:* Test isolated business logic, utilities, and components.
2. **Integration Testing**
   - *When needed:* Every feature. (Includes Contract testing).
   - *Purpose:* Verify the component works with its immediate dependencies (e.g., database, external services).
3. **System / End-to-End Testing**
   - *When needed:* For critical user journeys and validation testing.
   - *Purpose:* Validate that the feature works correctly in the real system.
4. **Regression & Acceptance Testing**
   - *When needed:* Mainly before release, or when changing core flows. (Includes Smoke and Sanity testing).
   - *Purpose:* Ensure existing functionality remains unbroken and acceptance criteria are met.
5. **Performance & Resilience Testing**
   - *When needed:* Mainly before release, or for performance-sensitive APIs. (Includes Load, Stress, and Spike testing).
   - *Purpose:* Ensure the system meets throughput/latency targets and degrades gracefully.
6. **Security & Accessibility Testing**
   - *When needed:* Mainly before release, or earlier for features involving auth, payments, or UI changes.
   - *Purpose:* Ensure the system is safe and accessible to all users.

---

## Validation Steps

Run every command from the worktree root in Git Bash. "Fixture test" means a named `it(...)` case in
`tests/migration-safety.test.ts`: open the file, confirm the case exists and asserts what the row
says, then confirm it passes in the R24 run. R16-R18 make temporary edits; each row says how to undo
them, and `git status --short` must print nothing once R18 is done.

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1  | Unit | `grep -nE "node:(fs\|path\|child_process)\|require\(" scripts/migration-safety.ts` prints nothing. Read the exported type: each finding has `rule`, `line` and `statement`. |
| R2  | Integration | `grep -n '"migrations:check"' package.json` shows a `tsx scripts/check-migrations.ts` command. `npm run migrations:check; echo rc=$?` ends with `rc=0`. |
| R3  | Integration | `git ls-tree -d --name-only 6a4b0f6f prisma/migrations/ \| sed 's#prisma/migrations/##' \| sort > /tmp/a.txt` and `node -e "const b=require('./scripts/migration-baseline.json');const l=Array.isArray(b)?b:b.migrations;console.log(l.map(m=>m.name).sort().join('\n'))" > /tmp/b.txt`. `diff /tmp/a.txt /tmp/b.txt` prints nothing and `wc -l < /tmp/a.txt` prints 109. Read the file: every entry's hash is 64 hex characters. |
| R4  | Integration | `npm run migrations:baseline && git diff --exit-code scripts/migration-baseline.json; echo rc=$?` ends with `rc=0`. |
| R5  | Unit | Fixture tests: `drop-object` on `DROP TABLE "X";`, `DROP TYPE "E";` and `DROP EXTENSION pg_trgm;`; no finding on `CREATE TABLE "X" ("id" TEXT);`. |
| R6  | Unit | Fixture tests: `drop-column` on `ALTER TABLE "T" DROP COLUMN "c";` and `ALTER TABLE "T" DROP "c";`; no finding on `ALTER TABLE "T" DROP CONSTRAINT "T_x_fkey";`, `ALTER TABLE "T" ALTER COLUMN "c" DROP DEFAULT;` or `ALTER TABLE "T" ALTER COLUMN "c" DROP NOT NULL;`. |
| R7  | Unit | Fixture tests: `alter-column-type` on `ALTER TABLE "T" ALTER COLUMN "c" TYPE INTEGER;` and `ALTER TABLE "T" ALTER COLUMN "c" SET DATA TYPE TEXT;`; no finding on `ALTER TYPE "E" ADD VALUE 'X';`. |
| R8  | Unit | Fixture tests: `set-not-null` on `ALTER TABLE "T" ALTER COLUMN "c" SET NOT NULL;`; no finding on `ALTER TABLE "T" ALTER COLUMN "c" DROP NOT NULL;`. |
| R9  | Unit | Fixture tests: `add-required-column` on `ALTER TABLE "T" ADD COLUMN "c" TEXT NOT NULL;`; no finding on `ALTER TABLE "T" ADD COLUMN "c" TEXT NOT NULL DEFAULT 'x';`, `ALTER TABLE "T" ADD COLUMN "c" TEXT;` or `ALTER TABLE "T" ADD COLUMN "c" INTEGER GENERATED ALWAYS AS (1) STORED NOT NULL;`. |
| R10 | Unit | Fixture tests: `rename` on each of the five forms named in R10; no finding on `ALTER INDEX "a" RENAME TO "b";` or `ALTER TABLE "T" ADD COLUMN "renameMatched" BOOLEAN NOT NULL DEFAULT true;`. |
| R11 | Unit | Fixture tests build the protected set from `prisma/migrations/20260820143949_p7_5de_order_search_trigram/migration.sql`, then expect `drop-trigram-index` on `DROP INDEX "Order_orderNumber_trgm_idx";` and `DROP INDEX IF EXISTS "User_email_trgm_idx";`, and no finding on `DROP INDEX "Product_slug_idx";`. `grep -n "trgm_idx" scripts/migration-safety.ts scripts/check-migrations.ts` prints nothing, because the names are derived and not hard-coded. |
| R12 | Unit | Fixture tests: `delete-rows` on `DELETE FROM "T";` and `TRUNCATE "T";`; no finding on `UPDATE "T" SET "c" = 1;`. |
| R13 | Unit | Fixture test: `ALTER TABLE "T" ADD COLUMN "a" TEXT, DROP COLUMN "b";` returns exactly one finding, with rule `drop-column`. |
| R14 | Unit | Fixture tests: no finding for `-- DROP TABLE "X";`, `/* DROP TABLE "X"; */` or `UPDATE "T" SET "note" = 'DROP TABLE x';`; one `drop-object` finding for `DO $$ BEGIN DROP TABLE "X"; END $$;`. |
| R15 | Unit | Fixture tests: a file whose third line starts `DROP TABLE` (after two comment lines) reports `line: 3`; a statement spanning lines 4-6 reports `line: 4`. |
| R16 | Unit + Integration | Fixture tests: a file containing `-- approved-destructive: #1932 drop the unused column` and a `DROP COLUMN` is approved. `-- approved-destructive: drop it now` (no number) and `-- approved-destructive: #1932 short` (reason under 10 characters) are not. Integration: `mkdir -p prisma/migrations/29991231000000_tmp_check`, then `printf -- '-- approved-destructive: #1932 validation of the header\nALTER TABLE "VendorEnquiry" DROP COLUMN "x";\n' > prisma/migrations/29991231000000_tmp_check/migration.sql`, then `npm run migrations:check; echo rc=$?`. It prints a line starting `::notice` that names `drop-column`, and ends with `rc=0`. Leave the folder for R17. |
| R17 | Integration | `printf 'ALTER TABLE "VendorEnquiry" DROP COLUMN "x";\n' > prisma/migrations/29991231000000_tmp_check/migration.sql`, then `npm run migrations:check; echo rc=$?`. It prints a line starting `::error file=prisma/migrations/29991231000000_tmp_check/migration.sql,line=1::` that names `drop-column` and mentions expand and contract, and ends with `rc=1`. Undo: `rm -r prisma/migrations/29991231000000_tmp_check`. |
| R18 | Integration | `printf '\n-- edited\n' >> prisma/migrations/20261225120000_multi_theme_storefronts/migration.sql`, then `npm run migrations:check; echo rc=$?`. It prints an error naming `20261225120000_multi_theme_storefronts` and saying applied migrations must not be edited, and ends with `rc=1`. Undo: `git checkout -- prisma/migrations/20261225120000_multi_theme_storefronts/migration.sql`. Then `mv prisma/migrations/20261225120000_multi_theme_storefronts /tmp/mts`, then `npm run migrations:check; echo rc=$?`. It names the missing folder and ends with `rc=1`. Undo: `mv /tmp/mts prisma/migrations/20261225120000_multi_theme_storefronts`. Finally `git status --short` prints nothing. |
| R19 | Integration | Fixture tests read the two real files named in R19 from disk, and assert at least one `drop-column` finding for the first and zero findings for the second. |
| R20 | Integration | `grep -n "migrations:check" .github/workflows/*.yml` prints exactly one line, in `quality.yml`. In that file the step sits inside the `quality:` job, after `- run: npm ci`. |
| R21 | Docs | `grep -n "approved-destructive" CLAUDE.md specs/architecture.md docs/developer-portal/sdd/operator-runbook.md` prints at least one line per file. Read each passage: it states the add-only rule, the header, and the owner's approval on the named issue. Then `npm run kms:validate`, `npm run kms:check-generated`, `npm run kms:assemble:internal` and a Next build in `kms/site-internal` each exit 0. |
| R22 | CI | `gh pr checks <PR>` shows `gates` passing. `gh run view <run-id> --log \| grep -n "migrations:check"` shows that the step ran in the `quality` job. |
| R23 | Docs | `git diff origin/staging -- CHANGELOG.md` shows an entry naming `#1932`. |
| R24 | Unit | `npm run lint`, `npm run format:check` and `npm run typecheck` each exit 0. `npx vitest run --maxWorkers=4` passes, and `tests/migration-safety.test.ts` is among the files it ran. |

## Staging checks

This slice changes nothing a shopper or store admin can see. It adds one CI step.

### SC-1: The migration check ran on the staging deploy

- **Covers:** #1932
- **Prerequisites:** read access to MerQify/shoplocal on GitHub.
- **Automated tests:** `tests/migration-safety.test.ts`

1. In the repository's Actions tab, open the `deploy-staging` run for this slice's merge commit.
   *Expected:* its quality job shows a step running `npm run migrations:check`, marked green. **Fail** if the step is missing or red.
2. Open https://aheed-staging.merqify.com/api/health.
   *Expected:* `commit` is this slice's merge commit and `db.ok` is `true`. The deploy completed and made no schema change.
