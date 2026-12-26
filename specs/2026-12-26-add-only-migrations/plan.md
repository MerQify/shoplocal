---
id: add-only-migrations-plan
title: "Add-only migration check (plan)"
audience: [dev]
type: spec
status: draft
version: "1.0.0"
updated: 2026-12-26
visibility: internal
summary: A CI check that fails on a new migration that would break the still-running Worker or lose data, and on any edit to an applied migration, unless an approved-destructive header names an issue.
tags: [migrations, ci, safety-net, phase-0]
related: [architecture, sdd-operator-runbook]
---

# Add-only migration check (plan)

Issue `#1932`, slice 1 of Phase 0 (`#1931`) of the MerQify Target Architecture v1.0, approved by the
owner on 26 Dec 2026.

**Goal:** make "every migration only adds" a rule CI enforces rather than one a reviewer has to
remember. Every later phase leans on it: expand-and-contract for the label columns, the
feature-profile switch and the role change all assume that rolling back code never needs a
database rollback (`#438`).

**Why the deploy window matters.** Both deploy workflows build, then run `prisma migrate deploy`,
then deploy the Worker (`deploy-staging.yml`, `deploy-production.yml`, `#434`). Between the migrate
step and the new Worker going live, the **old** Worker serves every store against the **new**
schema, and the same is true for as long as a rollback leaves the old code running. A migration is
safe in that window only if the old code keeps working against it, which in practice means it adds
and does not take away. The Aheed Food Centre cell migrates in the same workflow, so the window is
on the trading store too.

**Scope (this slice):**

- `scripts/migration-safety.ts`: a pure module with no I/O. It takes one migration's SQL text and
  returns the destructive statements it finds, each with a rule id, the 1-based line where the
  statement starts, and the statement text. It also parses the approval header.
- `scripts/check-migrations.ts`: the command-line runner behind `npm run migrations:check`. It
  reads `prisma/migrations/*/migration.sql`, skips the baseline, applies the rules to every other
  migration, verifies the baseline hashes, prints GitHub annotations, and exits 0 or 1.
- `scripts/migration-baseline.json`: the grandfathered list. One entry per migration folder present
  at `6a4b0f6f` (109 folders), each with the SHA-256 of its `migration.sql` after converting CRLF
  to LF. It is written once by `npm run migrations:baseline` and never grows: new migrations stay
  checked forever, which is harmless because they either pass or carry a header.
- `.github/workflows/quality.yml`: one new step in the `quality` job, so `gates` (pull requests)
  and both deploy workflows run it.
- `tests/migration-safety.test.ts`: every rule in both directions, the header, the baseline hash
  check, and the rules run over real past migrations.
- Persistent docs: the rule and the escape hatch in `CLAUDE.md` (Schema rules),
  `specs/architecture.md` §3.1 and the "what CI runs" list in
  `docs/developer-portal/sdd/operator-runbook.md`.

**Why a baseline file and not a git diff.** `quality.yml` also runs on a push to `main`, where
there is no `github.base_ref`; that is why the Gate 4 CHANGELOG check has to live in `gates.yml`.
A committed baseline gives the same answer on every event and locally, needs no fetch depth, and
catches a new migration given a back-dated folder name, which a timestamp cutoff would let through.

**Why hash the baseline.** Editing an applied migration is the trap behind `#895` and `#1482`:
`migrate deploy` never rechecks checksums, so the edit silently diverges between databases. The
same file that grandfathers old migrations can pin their content at almost no extra cost. A
deleted baseline migration fails too.

**The rules.** Matching runs on statements after removing `--` comments, `/* */` comments and
single-quoted string literals, so an explanatory comment or a backfill string never triggers a
rule. Dollar-quoted bodies (`DO $$ ... $$`) are **kept**, because a `DROP` inside one is real. An
`ALTER TABLE` statement is split into its actions at top-level commas, so one harmless action
does not hide a destructive one.

| Rule id | Fails on | Why it breaks the deploy window |
| --- | --- | --- |
| `drop-object` | `DROP TABLE`, `DROP TYPE`, `DROP VIEW`, `DROP SCHEMA`, `DROP SEQUENCE`, `DROP FUNCTION`, `DROP EXTENSION`, or any `DROP` statement other than `DROP INDEX` | Old code reads or writes the object |
| `drop-column` | An `ALTER TABLE` action `DROP COLUMN` (or the bare `DROP "col"` form) | Old code selects or inserts the column |
| `alter-column-type` | An `ALTER TABLE` action `ALTER [COLUMN] x [SET DATA] TYPE` | Old code's values may no longer fit or compare |
| `set-not-null` | An `ALTER TABLE` action `ALTER [COLUMN] x SET NOT NULL` | Old code inserting without the value fails |
| `add-required-column` | An `ALTER TABLE` action `ADD [COLUMN]` with `NOT NULL` and no `DEFAULT` (and not `GENERATED`) | Old code's inserts omit the column and fail |
| `rename` | An `ALTER TABLE` action `RENAME [COLUMN] ... TO`, `RENAME TO` or `RENAME CONSTRAINT`; `ALTER TYPE ... RENAME TO` or `RENAME VALUE` | Old code uses the old name |
| `drop-trigram-index` | `DROP INDEX` of an index created anywhere in the migrations with `gin_trgm_ops` | Prisma proposes dropping the hand-authored `pg_trgm` indexes on every migration (`#508`) |
| `delete-rows` | `DELETE FROM`, `TRUNCATE` | Data loss |

**The escape hatch.** A migration may still carry destructive statements when its file contains a
line `-- approved-destructive: #NNN <reason>`, where NNN is an issue number and the reason has at
least 10 characters. The check then passes that file and prints one notice per statement it
allowed, naming the rule. CI cannot tell who approved the issue: the owner's approval of a
destructive migration stays a review step, recorded on the named issue, as the architecture's
release governance says.

**Deliberately excluded:**

- `ALTER TABLE ... DROP CONSTRAINT`. Prisma emits a drop and re-add for every foreign-key change.
  Dropping a constraint does not break old code, so flagging it would make the header routine and
  worthless.
- `ALTER COLUMN ... DROP DEFAULT`. It can break an old insert only when the column is also
  `NOT NULL` and the old code relied on the database default. Prisma supplies most defaults in the
  client, the one past instance was safe, and the risk is too small for a rule that would mostly
  misfire. Recorded here so a later slice can add it if a real case appears.
- `DROP INDEX` of ordinary indexes, and `ALTER INDEX ... RENAME`. Prisma renames and recreates
  indexes. Losing one costs speed, not correctness; the trigram indexes are named because Prisma
  keeps trying to drop them.
- `UPDATE` backfills. They are how expand-and-contract copies data, and they are additive.
- Whether the named issue exists, is open, or was approved by the owner. That needs an API call
  and a token in a check that otherwise runs offline.
- Checking that a migration is safe against the **new** code (forward compatibility). That is what
  the build and tests already exercise.
- Rewriting or re-approving any of the 109 baseline migrations. Several are destructive (for
  example `20261110120000_vendor_enquiries_reshape` drops columns); they are applied everywhere
  and are history.

**Open items carried forward:** none. The rollback rehearsal that relies on this check is `#438`.

**Carried on this branch:** the two post-merge Document commits from `#1925`
(`38a5c30a` and `a4b48497`, cherry-picked from `d975f8d5` and `7c698772` on
`docs/1925-document`), per the carry-forward rule. Without them `npm run sdd:audit` reports two
gaps.
