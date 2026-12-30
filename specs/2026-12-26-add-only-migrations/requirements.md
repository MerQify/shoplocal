# Add-only migration check (requirements / acceptance criteria)

Issue `#1932`, Phase 0 slice 1 (`#1931`). A CI check fails when a migration that is not in the
committed baseline contains a destructive statement without an approval header, or when a baseline
migration is edited or deleted. `plan.md` gives the deploy-window rationale, the rule table and
what is deliberately excluded. "The fixture test file" below means `tests/migration-safety.test.ts`.

**The module and runner**

R1. `scripts/migration-safety.ts` exists and exports a function that takes one migration's SQL
    text and returns a list of findings, each with a rule id, a 1-based line number and the
    statement text. It imports nothing from `node:fs`, `node:path` or `node:child_process`.
R2. `package.json` defines `migrations:check`, which runs `scripts/check-migrations.ts` with `tsx`.
    On the branch as committed, `npm run migrations:check` exits 0.
R3. `scripts/migration-baseline.json` lists exactly the migration folders present in
    `prisma/migrations/` at commit `6a4b0f6f` (109 folders; `migration_lock.toml` is not a
    folder). Each entry has the folder name and the SHA-256 of its `migration.sql` with CRLF
    converted to LF.
R4. `package.json` defines `migrations:baseline`, which regenerates the baseline file from the
    folders on disk. Running it on the committed branch leaves `scripts/migration-baseline.json`
    byte-identical.

**The rules** (each has a fixture test proving it fires, and another proving its nearest
harmless form does not)

R5. `drop-object` fires on a `DROP` statement of any object other than an index, including
    `DROP TABLE`, `DROP TYPE` and `DROP EXTENSION`.
R6. `drop-column` fires on an `ALTER TABLE` action `DROP COLUMN "x"` and on the bare form
    `DROP "x"`. It does not fire on `DROP CONSTRAINT`, nor on `ALTER COLUMN "x" DROP DEFAULT` or
    `DROP NOT NULL`.
R7. `alter-column-type` fires on `ALTER COLUMN "x" TYPE ...` and `ALTER COLUMN "x" SET DATA TYPE ...`.
    It does not fire on `ALTER TYPE "Enum" ADD VALUE ...`.
R8. `set-not-null` fires on `ALTER COLUMN "x" SET NOT NULL`. It does not fire on
    `ALTER COLUMN "x" DROP NOT NULL`.
R9. `add-required-column` fires on `ADD COLUMN "x" TEXT NOT NULL` with no `DEFAULT`. It does not
    fire when the same action has a `DEFAULT`, is nullable, or is `GENERATED`.
R10. `rename` fires on `ALTER TABLE ... RENAME COLUMN`, `ALTER TABLE ... RENAME TO`,
    `ALTER TABLE ... RENAME CONSTRAINT`, `ALTER TYPE ... RENAME TO` and `ALTER TYPE ... RENAME VALUE`.
    It does not fire on `ALTER INDEX ... RENAME TO`, nor on a column whose name contains
    "rename", such as `ADD COLUMN "renameMatched" BOOLEAN NOT NULL DEFAULT true`.
R11. `drop-trigram-index` fires on `DROP INDEX "Order_orderNumber_trgm_idx"` (with or without
    `IF EXISTS`). The protected names are derived at run time from every migration that creates
    an index with `gin_trgm_ops`, not hard-coded. `DROP INDEX` of any other index does not fire.
R12. `delete-rows` fires on `DELETE FROM` and `TRUNCATE`. It does not fire on `UPDATE`.
R13. One `ALTER TABLE` statement with two actions, one harmless and one destructive (for example
    `ADD COLUMN "a" TEXT, DROP COLUMN "b"`), produces exactly one finding.
R14. No rule fires on words inside a `--` comment, a `/* */` comment or a single-quoted string
    literal. A destructive statement inside a `DO $$ ... $$` body does fire.
R15. Each finding's line number is the line where its statement starts in the original file.

**The header, the baseline and the run**

R16. A file containing a line `-- approved-destructive: #<digits> <reason of at least 10 characters>`
    passes. The runner prints one GitHub `::notice` per allowed finding, naming the file and the
    rule. A header with no issue number, or a reason under 10 characters, does not count as
    approval.
R17. A migration folder not in the baseline that has an unapproved finding makes the runner exit 1.
    It prints one `::error file=<path>,line=<n>::` annotation per finding, naming the rule and the
    expand-and-contract alternative.
R18. A baseline migration whose LF-normalised `migration.sql` hash differs from the baseline makes
    the runner exit 1, with an error naming the folder and saying that applied migrations must not
    be edited. A baseline folder missing from disk also exits 1.
R19. Running the rules over the real baseline migration `20261110120000_vendor_enquiries_reshape`
    returns at least one `drop-column` finding (proving the rules catch real Prisma and
    hand-authored SQL). Running them over `20261225120000_multi_theme_storefronts` returns no
    finding.

**Wiring and docs**

R20. `.github/workflows/quality.yml`'s `quality` job has a step that runs `npm run migrations:check`
    after `npm ci`. No caller workflow (`gates.yml`, `deploy-staging.yml`,
    `deploy-production.yml`) gains its own copy of the step.
R21. `CLAUDE.md` (Schema rules), `specs/architecture.md` §3.1 and
    `docs/developer-portal/sdd/operator-runbook.md` each state the add-only rule, the
    `-- approved-destructive: #NNN` header, and that the owner approves a destructive migration on
    the named issue.
R22. On the pull request, the `gates` workflow's `quality` job shows the `migrations:check` step
    passing.
R23. `CHANGELOG.md` updated (Gate 4).
R24. `lint`, `typecheck`, `test`, `format:check` all remain green after this slice.
