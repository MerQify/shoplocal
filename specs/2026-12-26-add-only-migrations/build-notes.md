# Add-only migration check (build notes)

Written at the end of Build, **before** the Clear. This is the one artifact the Clear bets on:
the validating context is fresh and has only the spec, the artifact, and this file.

Worktree: `E:\GitRepositories\shoplocal-wt-1932`, branch `feature/1932-add-only-migrations`, cut
from `origin/staging` at `6a4b0f6f`. Its `node_modules` is a **junction** to
`E:\GitRepositories\shoplocal-wt-1925\node_modules` (same schema as staging, no schema change in
this slice). Remove it with `rmdir` before `git worktree remove`, never through the junction.

Commits on the branch: `38a5c30a` and `a4b48497` (the carried `#1925`/`#1920` Document commits),
`6e715ff4` (spec), `cf0665d6` (build), then this stage's commit.

## What changed and why

- `scripts/migration-safety.ts` (pure, imports only `node:crypto`):
  - `maskSql` blanks `--` comments, nested `/* */` comments, single-quoted literals and
    dollar-quote delimiters with spaces, keeping newlines, so every offset (and so every line
    number) matches the original. Dollar-quoted bodies stay as code.
  - Statements are split at `;` and at the PL/pgSQL block words `THEN`, `ELSE`, `ELSIF`, `LOOP`,
    `BEGIN` and `DECLARE`. Each piece starts at its first statement keyword. That is how
    `DO $$ BEGIN IF EXISTS (SELECT …) THEN ALTER TABLE … DROP COLUMN … END IF; END $$` yields the
    `ALTER`, which is the real shape of `20261110120000_vendor_enquiries_reshape`.
  - `ALTER TABLE` bodies are split into actions at commas outside parentheses and quoted
    identifiers.
  - Exports: `findDestructiveStatements`, `parseApproval`, `hashMigration`, `trigramIndexNames`,
    `maskSql` and `RULE_ADVICE`.
- `scripts/check-migrations.ts`: the runner for `migrations:check` and `migrations:baseline`
  (`--write-baseline`).
  - It reads `prisma/migrations/*/` relative to the current directory, like the other scripts.
  - Errors go to stderr as `::error file=…,line=…::`, notices to stdout as `::notice …`, and a
    summary line ends each run.
  - Exits 1 on an empty directory or a folder without `migration.sql`, so it cannot pass vacuously.
- `scripts/migration-baseline.json`: `{ note, migrations: [{ name, sha256 }] }`, 109 entries,
  written by `npm run migrations:baseline` on the tree at `6a4b0f6f` (migrations unchanged since).
- `tests/migration-safety.test.ts`: 28 tests, all passing at build time.
- `.github/workflows/quality.yml`: the step sits right after `npm ci` in the `quality` job, so it
  fails fast before `db:generate`.
- Docs: a Schema rules bullet in `CLAUDE.md`, a §3.1 bullet in `specs/architecture.md`, and in
  `docs/developer-portal/sdd/operator-runbook.md` the CI job list plus a paragraph.

A survey at build time ran the rules over all 109 baseline migrations (they are skipped by the
runner, so this was a throwaway script). Every finding was genuinely destructive:

- 4 `set-not-null` in `20260808130000_multitenancy_vendor_scope`.
- 8 `drop-object`, across the promotion, reference-table, opening-hours, campaign and checkout
  migrations.
- 2 `alter-column-type` and 3 `drop-column` in `vendor_enquiries_reshape`.
- 3 `drop-trigram-index` in `20260911230835_vendor_relation`. That is the real `#508` accident,
  caught.

No false positives. The grep hits for `TRUNCATE` (a comment) and `RENAME` (the `renameMatched`
column) correctly produced none.

## Decisions taken during the build

- Identifiers are compared lower-cased and unquoted for the trigram set, so
  `"Order_orderNumber_trgm_idx"`, `order_ordernumber_trgm_idx` and a schema-qualified name all
  match.
- One `ALTER TABLE` with two destructive actions produces two findings on the same line. R13 only
  constrains the one-harmless-one-destructive case.
- `parseApproval` accepts the header anywhere in the file, not only at the top. It takes the first
  valid header, and one approval covers every finding in the file, as `plan.md` says.
- `RULE_ADVICE` gives every error its own safe alternative. `drop-column`, `drop-object`,
  `alter-column-type`, `set-not-null` and `rename` say "Expand and contract". Every error also says
  how to add the header if the owner has approved.
- `migrations:baseline` prints a warning that adding a migration to the baseline exempts it. It
  does not refuse, because the spec (R4) defines it as regenerating from disk.

## Deviations from the spec

None.

## Known-shaky areas

- **`migrations:baseline` is a loophole.** Someone (or an agent) can run it after adding a
  destructive migration and the migration becomes exempt. Defences are the printed warning, the
  docs' "never add a new migration to that baseline", and review: the diff to
  `scripts/migration-baseline.json` is visible in any PR. If validation thinks that is too weak, it
  is a Spec-level change (for example, refusing to add entries), not a `/fix`.
- **Statement splitting at PL/pgSQL words** can misfire on a quoted identifier spelled exactly
  `"begin"`, `"then"` or `"loop"` (none exist). `CASE … THEN … ELSE` inside an `UPDATE` splits
  harmlessly, because the pieces after the split start with no statement keyword.
- **Line endings.** The hash normalises CRLF to LF, so a Windows `autocrlf` checkout and the Linux
  runner agree. The CI half of this (R22) can only be proven on the real PR.
- **R18's undo** moves a migration folder to `/tmp`; on Git Bash that is `C:/Users/.../Temp`. Check
  `git status --short` is clean afterwards, as the row says.
- **Discovered, outside this slice:** the architecture doc and `#437`'s comment assumed alert
  checks would be a Cron Trigger in the app Worker. The app Worker exports no `scheduled` handler
  (operator runbook). Cron work runs in the separate scheduler Worker,
  `workers/scheduler/wrangler.toml`, which already has crons. `#437`'s spec must build on that
  Worker. This was recorded on `#437` and corrected in the architecture doc at this stage. It does
  not affect `#1932`.
