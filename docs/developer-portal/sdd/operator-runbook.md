---
id: sdd-operator-runbook
title: SDD Operator Runbook
audience: [dev]
type: runbook
status: approved
version: "1.6.0"
updated: 2027-01-02
visibility: internal
summary: Human-executable manual for the SDD delivery loop — Orient, Propose, Spec, Build, Document, Validate, Fix, Ship, Release, Document — covering what each stage does behind the scenes, how to run it by hand, how to verify it worked, and how to diagnose and recover when it doesn't.
tags: [runbook, sdd, workflow, process, operations]
related: [sdd-workflow, onboarding]
---

# SDD Operator Runbook

This is a manual for a human operator, not project documentation for end users. It exists so that
anyone — including a human with no Claude Code session running — can pick up the automated
"SDD loop" (Orient → Propose → Spec → Build → Document → Clear → Validate ⇄ Fix → Ship →
Document → Clear) by hand: run the same commands, read the same files, recognize the same failure
modes, and make the same judgment calls the assistant would.

It is scoped to **this repository's** implementation of the loop. The loop pattern itself
(spec-before-code, validate-from-a-fresh-context, document-before-clearing) is a generic discipline
that would transfer to another project; the concrete commands, script names, board ID, and file
paths below are **this repo's** wiring of it. Where a section is the general pattern, it says so;
where it's this repo's specific instance, it's marked "in this repo" or given as a live example.

**This document is a living artifact.** Whenever `/build-notes` or `/document` surfaces a new
failure mode, diagnostic trick, or decision point, it belongs here — not just in that slice's own
`build-notes.md`. See "Keeping this runbook current" at the end.

The authoritative source this runbook is derived from is `specs/sdd-workflow.md` — read that first
if the two ever disagree; this file explains *how to do the same thing by hand and what to do when
it breaks*, `specs/sdd-workflow.md` is the process definition itself. The individual stage
instructions Claude Code actually runs live in `.claude/commands/stage-name.md`.

---

## The loop, at a glance

```
ORIENT -> PROPOSE -> SPEC -> BUILD -> DOCUMENT (build notes)
                                        |
                                     CLEAR  <- switch to a "fresh" reviewer model/session
                                        |
                                   VALIDATE <-> FIX
                                        | (passes)
                                      SHIP
                                        |
                              DOCUMENT (final, incl. index rebuild)
                                        |
                                     CLEAR  <- switch back, loop to ORIENT
```

**Why it's shaped like this.** A session (human or AI) that just built something is the worst judge
of whether it matches the spec — it remembers the *intent* and reads that intent into the code
instead of checking the artifact against what was actually written down. The loop forces a hard
reset (a context Clear, or literally handing the work to a different reviewer) between "build" and
"validate" so the check runs against the spec-on-disk, which is the only version of the spec a
future maintainer will ever have. **The cost this buys**: everything load-bearing — decisions,
deviations, known-shaky areas, deferred items — must be written to disk *before* the reset. Anything
that only exists in a conversation or in someone's head is gone once the reset happens.

**The four non-negotiable gates**, expanded across this loop's stages:

| Gate | Enforces | Lands at |
|---|---|---|
| 1 — Propose before work | An issue + approval exist before implementation starts | Propose |
| 2 — Spec before code | `requirements.md` exists before source changes | Spec (mechanically checked at commit — see below) |
| 3 — Validate before done | Lint/typecheck/test/build + the spec's own validation table all pass | Validate (mechanically checked in CI) |
| 4 — Changelog before merge | A CHANGELOG entry lands on the branch before it merges | Document (build notes) (mechanically checked at push and in CI) |

## The two machine checks

Two commands turn the loop's two honor-system promises into exit codes. **In this repo**, both live
in one script (`scripts/sdd-check.ts`) and share its base-ref resolution logic with the git hooks
below.

| Command | Runs at | Question it answers |
|---|---|---|
| `npm run sdd:preclear` | End of Document (build notes), before the first Clear | Would clearing right now destroy anything? |
| `npm run sdd:audit` | Start of Orient | Did the *previous* loop's last shipped slice — and last promotion — actually get documented? |

Generic pattern: any project running this loop should have an analogous pair — one gate that blocks
the destructive reset until everything is on disk, one gate that runs *after* the point where every
other check has already fired, because nothing else in the loop checks anything after Ship.

**Neither check is a substitute for judgment.** `sdd:preclear` proves files exist and the tree is
clean — not that the build notes are any good. `sdd:audit` proves a roadmap row *mentions* a slice —
not that the row is worth reading.

### `sdd:preclear` — exact mechanics (this repo)

1. Shells out to `npm run kms:check-generated`, which rebuilds **every** file
   `kms:build-index` writes and diffs each against what's on disk. Any stale artefact = failure,
   and it names all of them rather than stopping at the first. `ARTIFACT_INDEX.md` is compared with
   its timestamp/commit footer stripped; `app/(admin)/staff/runbook/docs.ts` is compared exactly,
   having no footer. Where the only difference *was* normalised away it restores the original bytes,
   so a footer-only rebuild doesn't masquerade as real uncommitted work in the clean-tree check
   below; genuine drift is left regenerated, because committing it is the fix.
   Until 2026-09-02 this step rebuilt both files but only ever *checked and restored* the index
   (#537) — so a stale `docs.ts` was silently regenerated and left dirty, showing up as an
   unexplained modified file with nothing connecting it to the index.
2. Resolves a base ref: `origin/staging`, else `origin/main`, else "offline, don't block."
3. Diffs `HEAD` against that merge-base to find every `specs/YYYY-MM-DD-slug/` directory touched
   (committed *or* still dirty) on this branch.
4. For each such slice directory, confirms `plan.md`, `requirements.md`, `validation.md`,
   `build-notes.md` all exist, and that `build-notes.md` contains all four required headings
   (`## What changed and why`, `## Decisions taken during the build`, `## Deviations from the spec`,
   `## Known-shaky areas`) — these must match `specs/templates/feature-spec/build-notes.md` exactly,
   because the check does a literal substring match.
5. For a slice dated on or after `GATE5_FROM` (`scripts/sdd-staging-checks.ts`), confirms
   `validation.md` has a `## Staging checks` section with at least one `### SC-n:` check, and
   every numbered step in it carries `*Expected:*` (gate 5, `#1806`).
6. Confirms `CHANGELOG.md` is in the diff against the base ref (Gate 4).
7. Confirms `git status --porcelain` is empty.

Exit 0 only if all of the above pass. It does **not** check that the build notes say anything
useful, that a persistent doc got updated, that deferred items became issues, or that a worktree's
work is accounted for — those are still on the operator.

### `sdd:audit` — exact mechanics (this repo)

1. Reads a baseline constant (`LOOP_BASELINE_SLICE`, currently `2026-08-10-p3d-shop-your-list`) —
   slices dated on/before it predate this loop and are deliberately not policed.
2. For every `specs/date-*/` directory dated after the baseline: checks `specs/roadmap.md`'s
   change-log table for a row whose text contains the literal string `specs/slice/` (not just the
   slice's name in prose — a row has to cite the *path*), and checks `ARTIFACT_INDEX.md` for
   `specs/slice/plan.md`.
3. Separately, lists every `staging -> main` PR merged since the baseline date (`gh pr list --base
   main --state merged`) and checks the roadmap for a row citing `PR #n` literally. A promotion
   merged *after* the roadmap's last edit is reported as "pending carry-forward," not a failure —
   its row can only land on the next slice's branch. If `gh` is unavailable or unauthenticated, this
   half is **skipped**, not passed — a skip line in the output is not a clean bill of health.
   The same list is then checked for a `releases/*.md` whose `promotion` front-matter names each
   promotion merged on or after `GATE5_FROM` (gate 5), with the same carry-forward rule against
   the last `releases/` edit.
4. Exit 1 if any gap was found; the message says to fix it **on the current branch**, not to note it
   and move on, because this is the only check in the whole loop that runs after Ship — a gap here
   is real undone work, not noise.

## The delivery board

**In this repo**: GitHub Project `#2` "Aheed Online Store — Delivery" (owner `sriahead`), read/write
via `gh project item-*` and `gh issue *`. It is a generated **view**, not a second plan — scope and
acceptance criteria live only in `specs/`; the board holds status only.

The one rule every stage has to respect: **`Done` means in production, not merged.** Slice PRs merge
into `staging`, not the repo's default branch, so a PR's `Closes #NN` does not fire on that merge —
the issue only closes (and the board only shows `Done`) when the work is promoted `staging -> main`.
A staging-only merge should show **In Review**. This is why open issues for already-staging-deployed
work are *expected*, not a backlog leak — and why a board reconciliation pass (Document (final))
exists at all.

| Stage | Board action |
|---|---|
| Propose | Issue added to the project, Phase set, Status left at **Backlog** |
| Build | Move to **In Progress** |
| Ship — merged to staging | Move to **In Review** (never Done yet) |
| Ship — promoted to main | Issue auto-closes → **Done** |
| Document (final) | Reconcile the whole board against reality |

**Observed failure mode (found live during a 2026-08-25 Orient on this repo):** three issues whose
code was already merged to staging — two slices' worth — still showed **Backlog**, and a third
showed **In Progress** despite being fully merged. The board had simply never been reconciled because
the Document (final) pass for those slices hadn't run yet. Nothing enforces this mechanically; a
stale board is only caught by a human or an agent actually comparing `gh project item-list` output
against `git log` / `gh pr list`, which is exactly what Orient step 6 and Document (final) step 4
below exist to do.

## CI ("gates") — what actually runs, and what it does not

**In this repo**, `.github/workflows/gates.yml` runs on every PR into `staging` or `main`. It calls
the reusable `quality.yml`, which holds two jobs: `quality` (`npm ci` → `migrations:check` →
`db:generate`, schema-only, no DB connection → `lint` → `format:check` → `typecheck` → `test`) and `kms` (KMS front-matter
validation → `kms:check-generated`, the same check `sdd:preclear` runs, executed independently in CI
so a local skip still gets caught). `gates.yml` itself then adds the Gate 4 CHANGELOG diff check
(against `origin/base-branch`, fetched fresh in CI — this is why a moved PR base can make a diff
that existed locally vanish in CI). On PRs into `main` only, it adds the Gate 5 step: a
`releases/*.md` changed in the PR must pass `npm run release:notes -- --check` over
`origin/main..<PR head>` (see **Stage: Release**).

`deploy-production.yml` calls the same `quality.yml` on every push to `main`, passing
`kms_blocking: false` (#537, resolving #473). So the KMS checks run on the production path but do
not block the deploy: by then the content has already merged, and failing the deploy cannot
un-merge a stale artefact — it only withholds whatever fix that push carries. The failure still
shows as a red `kms` job with `::error::` annotations. Everything in the `quality` job stays
blocking on both paths. Before this, `deploy-production` ran **no** KMS checks at all, on the
strength of a claim that the staleness check needed `github.base_ref`; it never did.

**`migrations:check` keeps every migration additive** (`#1932`). Both deploy workflows build,
migrate, then deploy the Worker, so the old Worker runs against the new schema in between, and
again after any code rollback. The check fails on a migration outside
`scripts/migration-baseline.json` that drops a table, type or column, changes a column type, sets
`NOT NULL`, adds a required column without a default, renames, deletes rows, or drops one of the
hand-authored `pg_trgm` indexes. It also fails when an applied (baselined) migration is edited or
deleted. A destructive migration passes only with a line `-- approved-destructive: #NNN <reason>`
(reason of 10 or more characters); the owner approves it on that issue before the PR merges, and
the check prints a `::notice` for each statement it let through. CI checks only the header's shape,
not who approved it. It needs no base ref, so it gives the same answer on a PR, on a push to `main`
and locally. Rules and exclusions: `specs/2026-12-26-add-only-migrations/plan.md`.

**Checking it still works (post-ship sanity check, `#1932`).** Last run: 2026-12-26, on `staging`
after PR #1933 (`eab4d1c8`). Steps 1-3 passed. Steps 4-12 passed on the feature branch before the
merge (same code). Step 13 has not been run.

Run steps 4-12 from a clean checkout in Git Bash. Each one writes a throwaway migration
`prisma/migrations/29991231000000_sanity/migration.sql` with `printf -- '<sql>\n' > …`, then runs
`npm run migrations:check; echo rc=$?`, then deletes the folder with `rm -r` before the next step.
Use `printf --`, because a body that starts with `--` is otherwise read as an option and writes an
empty file, which passes for the wrong reason.

1. **Clean tree:** `npm run migrations:check; echo rc=$?`.
   *Expected:* `109 of 109 applied migration(s) verified unchanged, 0 newer migration(s) checked, 0 problem(s)` and `rc=0`.
2. **The step ran in CI:** open the latest `deploy-staging` run, job `quality / quality`.
   *Expected:* a green `npm run migrations:check` step with the same summary line. This proves the
   CRLF-normalised hashes match on Linux.
3. **Deploy healthy:** read `/api/health` on `aheed-staging.merqify.com`,
   `srimart-staging.merqify.com` and `staging.aheedfoodcentre.co.uk`.
   *Expected:* `commit` is the merge, `db.ok` is `true` and `reference.reachable` is `true`.
4. **Additive change passes:** `ALTER TABLE "Vendor" ADD COLUMN "sanityNote" TEXT;`.
   *Expected:* no annotation; `rc=0`; the summary says `1 newer migration(s) checked`.
5. **Column drop fails:** `ALTER TABLE "Vendor" DROP COLUMN "sanityNote";`.
   *Expected:* `::error file=prisma/migrations/29991231000000_sanity/migration.sql,line=1::drop-column: …`
   with the expand-and-contract advice; `rc=1`.
6. **Required column:**
   - `ALTER TABLE "Vendor" ADD COLUMN "sanityFlag" BOOLEAN NOT NULL;` fails with `add-required-column`.
   - The same with `DEFAULT false` passes.
7. **Renames, and a look-alike:**
   - `ALTER TABLE "Vendor" RENAME COLUMN "name" TO "displayName";` fails with `rename`.
   - `ALTER TYPE "VendorRole" RENAME VALUE 'STAFF' TO 'MEMBER';` fails with `rename`.
   - `ALTER TABLE "Vendor" ADD COLUMN "renameCount" INTEGER NOT NULL DEFAULT 0;` passes. The word
     inside a column name must not trigger.
8. **Trigram indexes:**
   - `DROP INDEX "Order_orderNumber_trgm_idx";` fails with `drop-trigram-index`. This is the
     statement Prisma keeps generating, `#508`.
   - `DROP INDEX "Product_slug_idx";` passes.
9. **Comments, strings and DO blocks:**
   - A file with `-- we do NOT DROP TABLE "Vendor" here`, then
     `UPDATE "Vendor" SET "name" = 'DROP TABLE x' WHERE false;`, passes.
   - `DO $$ BEGIN DROP TABLE "Sanity"; END $$;` fails with `drop-object`.
10. **Approval header:**
    - `-- approved-destructive: #1932 sanity check of the header`, then `DROP TABLE "Sanity";`,
      passes with one `::notice … drop-object allowed by approved-destructive #1932 …`.
    - The same with the reason `short` fails. A reason needs at least 10 characters.
11. **Row deletion:** `DELETE FROM "Vendor" WHERE false;` fails with `delete-rows`.
12. **Applied migrations:**
    - Append `-- edited` to `prisma/migrations/20261225120000_multi_theme_storefronts/migration.sql`.
      *Expected:* `has been edited. Applied migrations must not be edited`, `108 of 109`, `rc=1`.
      Restore it with `git checkout -- <file>`.
    - Convert the same file to CRLF line endings (`sed -i 's/$/\r/' <file>`).
      *Expected:* still `109 of 109`, `rc=0`. Restore it.
    - Move the folder away.
      *Expected:* `is missing … must not be deleted`, `rc=1`. Move it back.
13. **A real pull request (optional, not yet run):** open a draft PR into `staging` that adds a
    `DROP COLUMN` migration.
    *Expected:* `gates`' `quality / quality` job is red at the `migrations:check` step, with the
    annotation on the file. Close the PR without merging.

Finish with `git status --short`. *Expected:* nothing.

**Gate 2 has no CI check at all — `hooks/pre-commit` is its only enforcement** (verified
2026-10-05, `#994`). No workflow in `.github/workflows/` references `requirements.md`. Until that
date `hooks/pre-commit`'s own header claimed "local fast feedback; gates.yml is the real
enforcement", which was false and invited exactly the wrong conclusion: a `--no-verify` on that
hook is a bypass of the gate, not of a local convenience, and a contributor who has not run
`scripts/bootstrap.sh` (so has no `core.hooksPath`) is not subject to Gate 2 in any form. The
`#994` exemption for generated KMS artefacts is therefore written as a list of **exact paths**
rather than a pattern. Adding a real CI check is tracked separately — see the issue referenced
from `#994` — `#998`.

**What it deliberately does not run**, because it would slow down every PR for something only a
minority touch: the internal docs site build (`kms:assemble:internal` + a real Next build in
`kms/site-internal`). A change to `docs/*.md` or `specs/*.md` that breaks that build passes `gates`
clean and only fails on the *next* push, on a separate `deploy-docs-internal` workflow — see the
Validate section's docs-specific note below. (This document is itself one of those files — it goes
through that exact pipeline to reach the internal site you may be reading it on.)

Separately, `deploy-staging.yml` (on push to `staging`) and `deploy-production.yml` (on push to
`main`) each run `prisma migrate deploy` against the **direct** (unpooled) database URL, then build
and `wrangler deploy`. These are the only places a migration actually reaches a shared database in
the normal flow — CI applies migrations, not a developer's machine, not the Worker at request time.

**Scheduled workflows that touch production data** run on GitHub Actions, because the OpenNext
Worker exports no `scheduled` handler. Each does nothing until it is on `main`:

- `image-hub-sync.yml` (`#1705`), cron `17 2 * * *` (02:17 UTC), plus a manual dispatch with
  `cell`, `limit` and `dry_run`. For the `afc` and `merqify` production cells it runs
  `scripts/import-images-to-hub.ts --apply`. That copies every product and category image without
  a hub record into the MerQify Image Hub. The job goes red when any import, storage read or usage
  record fails, or when a GitHub secret it needs is missing (the missing secret is named in the
  log). Secrets and its sanity check: `env-setup.md`, "Nightly Image Hub sync".
- `fill-product-images.yml` (`#518`), cron `0 3 * * *`, fills a small batch of placeholder-only
  products on MerQify production.

GitHub starts scheduled runs late, often by hours (`fill-product-images.yml`'s 03:00 ran at about
11:00 UTC on 2026-11-18..20). Read a run's actual start time; never assume the cron time.

---

## Global cross-cutting gotchas

These aren't tied to one stage — they recur across several and are worth knowing before starting
any of them.

- **A worktree's work is invisible to every check run from the main checkout.** If a Build happened
  in an isolated sub-agent worktree (`.claude/worktrees/id/` in this repo's convention, on its own
  branch), `git status`, `git log`, `sdd:preclear`, and a plain read of the main directory all report
  clean/unaware — none of them look one level down. `git worktree list` is the only thing that
  surfaces it. **First observed 2026-08-25 in this repo**: a fresh Validate context found nothing
  wrong by every check it knew to run, because it never ran `git worktree list`; a human had to name
  the path before the work was found. Run `git worktree list` at the start of Orient and Validate as
  a matter of course, not just when something already looks wrong.
- **A Windows checkout can disagree with Linux CI on formatting/line-endings.** `core.autocrlf`
  rewrites line endings on checkout, which can make `prettier --check` flag files that are genuinely
  fine on the real CI runner. When local and CI disagree, **CI is the authority** — verify by
  diffing the actual committed blob (`git show HEAD:file`) rather than reflexively reformatting.
- **A `.env`/config value can point somewhere different than you expect.** If a project reads config
  from more than one source with a defined precedence (e.g. a deploy-context override vs. a local
  file), a live check can silently validate against the wrong target if you didn't confirm which one
  is actually in effect before starting. Compare *before*, not after a confusing result.
- **A destructive git operation always needs a `git status` first.** Before anything that can
  discard uncommitted work (`checkout`, `restore`, `reset`, `clean`, force-push), check what's
  actually sitting in the tree/worktree first — stash or commit it if it's not obviously disposable.

---

## Stage: Orient

### Purpose
Ground every subsequent decision in the *actual current state* of the repo, not in what a planning
document or the previous conversation assumed. This is a **read-only** stage — nothing gets written
except the operator's own understanding.

### Inputs
- The working tree and its git history/branches.
- `origin/main-line-branches` (fetched fresh — a stale local view of a remote branch is exactly
  the trap this stage exists to avoid).
- Whatever planning docs exist (a roadmap, an architecture doc) — treated as a *hypothesis* to
  verify, not a fact.
- On re-entry after a Clear: the previous loop's spec, build notes, and final documentation, all on
  disk, with no memory of the conversation that produced them.

### What happens behind the scenes
- Reads the actual code/config for the area about to be touched, not just a doc describing it —
  planning docs go stale (a phase-tag can outlive the thing it tagged).
- Checks whether the next roadmap-listed item is *actually* buildable now — i.e. its prerequisites
  genuinely exist in the code/schema, not just "it's next in the list."
- `git fetch`, then measures actual divergence between the relevant long-lived branches
  (`git log base..ahead --oneline`).
- **Divergence alone doesn't prove the commits were reviewed.** Cross-checks the commit range against
  `gh pr list --state all` — commits with no corresponding merged PR were pushed directly, meaning
  CI's gate never ran on them. (Observed once in this repo: six slices' worth of commits after a
  given PR turned out to be direct pushes, and the one PR that *did* run gates in that window had
  failed and been merged anyway.)
- Runs `git worktree list` (see Global gotchas above).
- Runs the audit machine check (`npm run sdd:audit` in this repo).
- Reads the delivery board as the *status* layer only (`gh project item-list id --owner owner
  --format json`) — never as the source of scope.

### Manual procedure
1. `git fetch origin`
2. `git status` and `git branch -vv` — confirm what's actually checked out and how it relates to
   its remote.
3. `git log origin/main..origin/staging --oneline` (or the equivalent pair for your project) —
   read the actual list, don't just eyeball the count.
4. `gh pr list --base main --state all --limit 15` and `gh pr list --base staging --state open` —
   cross-check against step 3's commit range.
5. `git worktree list` — note anything beyond the main checkout.
6. `npm run sdd:audit` (or the project's equivalent) — read every line, not just the exit code.
7. `gh project item-list project-id --owner owner --format json --limit 500` (the default limit
   is often too low to see everything — check the tool's own default and raise it explicitly).
8. Read the last ~10–15 rows of the roadmap/change-log doc directly, to see what the *last*
   documented state actually was, not what a summary claims it was.
9. Read the most recent `specs/date-*/build-notes.md` if one exists and hasn't been superseded.

### Expected results
A short grounding summary the operator can act on: what's actually true (branch state, board state,
audit gaps) vs. what a stale doc or a resumed conversation assumed, with every discrepancy named
explicitly rather than silently corrected.

### Troubleshooting and recovery
| Symptom | Likely cause | What to do |
|---|---|---|
| `sdd:audit` reports gaps | Previous loop's Document (final) never landed | Fix it **on the current branch** — do not note it and proceed; it's real undone work (see the audit's own exit message) |
| Board status contradicts `git log`/`gh pr list` | Document (final) reconciliation step was skipped for a prior slice | Trust the repo, flag the board as needing reconciliation, fix it in the current Document (final) pass |
| `git log origin/main..origin/staging` is huge and unfamiliar | Several slices have shipped to staging without a promotion PR yet | Not itself a problem — but flag it: production is that many slices stale, and any new work should account for what's already queued for promotion |
| A roadmap-listed "next" item won't build | Its prerequisite code/data doesn't exist yet, despite the roadmap ordering suggesting it should | Stop; this is a Propose-stage question (re-sequence, or build the prerequisite first), not something to route around silently |
| `gh` commands fail or hang | Not authenticated, rate-limited, or GitHub itself is degraded | `gh auth status`; check the relevant status page before assuming the repo/tooling is broken (see Ship's note on this below) |

### Where to investigate
The roadmap/change-log doc's tail end (most recent rows), the last few `specs/*/build-notes.md`
files, `git log --oneline -30`, and the audit/board output itself — all of it is already being
generated; this stage is about *reading* it accurately, not producing new records.

### Decision points
None that block progress by themselves — Orient is diagnostic. But anything it surfaces (an audit
gap, a stale board, an unbuildable roadmap item) becomes the thing Propose has to explicitly address
next, not something to quietly work around.

---

## Stage: Propose

### Purpose
Gate 1. Decide *what* is about to be built and get explicit sign-off before any spec or code exists,
calibrated to how big a decision it actually is — not every change deserves a planning session.

### Inputs
Whatever Orient surfaced, plus the operator's own judgment about whether this is routine or a real
fork in approach.

### What happens behind the scenes
- Classifies the work: routine/single-obvious-approach vs. a real fork (an architecture choice, a
  missing input like a design asset, more than one defensible technical approach).
- For anything beyond a trivial fix: opens a tracking issue *before* the spec — this is what the
  eventual PR's closing keyword and the CHANGELOG entry both anchor to.
- Adds that issue to the delivery board immediately, with its Phase set, Status left at Backlog. An
  issue that never reaches the board is invisible to every later board-reconciliation step.
- Assigns the issue to its roadmap milestone/phase.
- Waits for explicit approval before Spec/Build begins.

### Manual procedure
1. Decide: is there genuinely more than one defensible way to do this, or a missing input only a
   human can supply? If yes, write out the alternatives and *why* each loses, and ask rather than
   guess. If no, state the one-paragraph plan and move on — don't manufacture ceremony.
2. `gh issue create --title "..." --body "..."` (or your tracker's equivalent).
3. `gh project item-add project-id --owner owner --url issue-url`, then set its Phase field
   and confirm Status is Backlog.
4. `gh issue edit number --milestone "Phase name"` (or equivalent) so the issue and the board
   phase agree.
5. Get explicit approval before proceeding to Spec.

### Expected results
An open issue, present on the board with the right Phase, Status `Backlog`, and an explicit "go
ahead" from whoever owns the decision.

### Troubleshooting and recovery
| Symptom | Likely cause | What to do |
|---|---|---|
| Work starts without an issue existing | Skipped for something that turned out not to be trivial | Stop, open the issue retroactively, backfill the board entry — don't let a PR reference nothing |
| An old approval is being stretched to cover new scope | Scope grew since the original decision | Treat it as a new decision — approval for one thing is not blanket approval for an unrelated one, even from the same conversation |
| Issue never appears on the board | The `item-add` step was forgotten | Board reconciliation (Orient's step 6 / Document's board step) is what catches this later, but check for it now rather than relying on that safety net |

### Where to investigate
The issue tracker itself and the board — this stage's whole output is those two records plus the
approval, nothing else persists yet.

### Decision points
**This is itself a decision-point stage.** Anything with more than one defensible technical answer,
or any missing input only a human can supply (a design asset, an account decision, a data-model
choice with real tradeoffs) must be surfaced explicitly and answered by the human, not assumed. Do
not proceed to Spec on a guessed answer to a genuine fork.

---

## Stage: Spec

### Purpose
Gate 2. Write down, precisely enough that a reader with **no memory of this conversation** can
check it, what "done" means — before any implementation code exists. Under a loop with a hard
context reset before validation, the spec is the *only* thing the post-reset check has to go on; an
ambiguity that a same-context reviewer would have silently resolved from memory becomes a real
failure mode here.

### Inputs
The approved proposal from the previous stage; existing spec template files to copy from (never
write from a blank file or from memory of "the last slice's shape" — that drift is how a required
file gets silently dropped over time).

### What happens behind the scenes
- Copies a fixed three-file template into a new dated slice directory: a narrative plan file
  (goal, scope, what's deliberately excluded, rationale — carries any front-matter and is the file
  a docs index would track), a numbered requirements file (`R1..Rn`, each one an objectively
  checkable sentence — a command exits 0, a file has property X, a route returns Y; no "should"
  language), and a validation file (one `| Requirement | How to verify |` row per requirement, each
  a concrete, runnable step).
- If the slice changes a **standing decision** (architecture, tech choice, a design-system token),
  also updates the relevant persistent doc — the dated slice folder is the one-time record, the
  persistent doc is what every future session reads as current truth.
- Runs an adversarial self-review before presenting: what's missing, ambiguous, or quietly out of
  scope? Deferred items get listed explicitly rather than left to vanish silently. Checked against
  existing standing decisions for contradictions.
- Commits the spec files as their own commit, before any implementation commit.

### Manual procedure
1. `cp specs/templates/feature-spec/plan.md specs/templates/feature-spec/requirements.md specs/templates/feature-spec/validation.md specs/date-slug/`
2. Fill `plan.md`: goal, scope, explicit exclusions, rationale, front-matter.
3. Fill `requirements.md`: `R1..Rn`, each a single falsifiable sentence.
4. Fill `validation.md`: one table row per requirement, each row a command or concrete step with an
   unambiguous pass/fail outcome — written for someone who wasn't in the room.
5. If a standing decision changed, edit the relevant persistent doc in the same pass.
6. Re-read the whole draft adversarially: what did I leave out, what's ambiguous, what silently
   changed scope?
7. Present for approval; on approval, commit the three (or four, with the persistent doc) files as
   one commit, separate from any implementation commit that follows.

### Expected results
A committed, approved spec directory with all three required files, each internally consistent, with
every requirement traceable to a concrete validation step.

### Troubleshooting and recovery
| Symptom | Likely cause | What to do |
|---|---|---|
| A required file is missing (e.g. only two of the three) | Copied from a previous slice's shape instead of the canonical template, and that slice had already drifted | Always copy from the canonical template directory, never from the most recent slice |
| A requirement can't be checked without "should"/subjective judgment | The requirement was written before the concrete mechanism was known | Rewrite it as an objective, checkable statement, or defer that judgment to a documented manual browser/UI check explicitly named as such |
| A validation row's literal check is broader or narrower than the requirement's actual intent | Common trap: a `grep` written to catch a pattern also matches the **explanation of why that pattern is deliberately absent** (a comment, a rationale sentence) | Scope the check to the actual construct (e.g. match a className attribute, not a bare word), or assert the property via a real test, rather than a naive text match |
| A requirement's own wording is broader than what its validation row actually checks | The prose was written expansively ("anywhere on this branch") while the practical check only covers the real enforcement surface | At Spec time, scope the requirement's text to match what's actually checkable/enforced — a requirement broader than its own validation is a requirement two people can satisfy differently |

### Where to investigate
`specs/templates/feature-spec/` for the canonical shape; any existing ADR or persistent doc for
standing decisions this slice must not silently contradict.

### Decision points
Whether a change constitutes a "standing decision" requiring a persistent-doc update, versus a
one-off slice detail, is a judgment call — when in doubt, write the persistent-doc update; a
missing one is far more expensive to discover later than an unnecessary one is to write now.

---

## Stage: Build

### Purpose
Implement exactly what the approved spec describes. Nothing more, nothing less.

### Inputs
The approved `requirements.md` (must exist — Build does not proceed without it). Existing code
conventions, ports/adapters/utilities already in the codebase.

### What happens behind the scenes
- Confirms an approved spec exists before writing any source; if not, stops and returns to Spec.
- Moves the tracking issue to **In Progress** on the board.
- Reuses existing patterns before creating new ones.
- Matches established conventions (design tokens over raw values, existing architectural layering,
  existing file/module shape for the area being touched).
- Builds only what `requirements.md` describes. A gap noticed but out of scope is *recorded*, not
  silently added — it becomes a future Propose candidate.
- **Shapes code for testability against the acceptance criteria** — specifically, if a requirement
  asserts a runtime property (atomicity, idempotency, a specific live behavior), the function under
  test needs to be callable directly from a plain script with its dependencies passed explicitly
  (e.g. a database client and a tenant/user id as parameters) rather than resolved internally from
  request context. Otherwise no later stage can prove the property outside a full running request.

### Manual procedure
1. Confirm `specs/date-slug/requirements.md` exists and is approved.
2. Move the issue to In Progress on the board.
3. Search the codebase for an existing utility/pattern before writing a new one.
4. Implement each requirement, matching existing conventions.
5. When something out-of-scope is noticed, write it down (a comment, a note) rather than fixing it
   inline — it's a future issue, not a silent addition to this branch.
6. Stop when `requirements.md` is satisfied — do not self-certify against `validation.md` here; that
   happens in a later, separate stage on purpose.

### Expected results
Working code on the branch that satisfies every requirement, following existing conventions, with
no undisclosed scope creep.

### Troubleshooting and recovery
| Symptom | Likely cause | What to do |
|---|---|---|
| A requirement can't be satisfied without resolving something from ambient/request context | The code wasn't shaped for standalone testability | Refactor to accept the needed context as explicit parameters — this is a Build-stage fix, not a later one |
| Mid-build, a requirement turns out to be wrong or contradictory | The spec had a real gap | Stop and flag it — going back to Spec is correct; guessing and building around it is not |
| Temptation to fix an unrelated bug noticed while in the area | Scope creep | Note it, don't fix it here — becomes a Propose candidate |

### Where to investigate
`requirements.md` itself is the only authority for what to build; existing similar features in the
codebase for the convention to match.

### Decision points
Whether an in-flight discovery is "in scope, just under-specified" (fix it now, referencing the
requirement) vs. "genuinely new scope" (defer it) is a judgment call — default to deferring when
unsure, since silent scope growth is exactly what this stage exists to prevent.

---

## Stage: Document (build notes)

### Purpose
Write to disk **everything that must survive the upcoming Clear**. This is explicitly a
write-to-disk stage, not a summary — anything left only in the conversation is destroyed by the
reset that follows it.

### Inputs
Everything decided/discovered during Build that isn't already captured in code or the spec: design
decisions the spec didn't dictate, deliberate deviations, known-shaky areas, anything deferred.

### What happens behind the scenes
- Writes `specs/date-slug/build-notes.md` from the canonical template — four fixed headings
  (What changed and why / Decisions taken during the build / Deviations from the spec / Known-shaky
  areas). The machine check (`sdd:preclear`) does a literal substring match on these headings, so
  they must be present verbatim even if a section's content is "None."
- **Writes the Gate 4 CHANGELOG entry now** — not at the final Document stage. It must be on the
  branch before the PR merges, and both the local pre-push hook and CI enforce a diff against the
  base branch. Because CI's check diffs against the PR's *current* base, if another PR merges first
  and moves that base, an already-satisfied diff can vanish — write it before opening the PR, not as
  a follow-up push after.
- Updates any persistent doc whose standing decision this slice actually changed (same list as
  Spec) — these belong on this branch, not deferred.
- Files a tracked issue for every deliberately deferred item, while the reasoning is still fresh —
  never left as a comment or an assumption the next session will remember.
- **If Build happened in an isolated sub-agent worktree**, names that worktree's exact path and
  branch explicitly in "What changed and why." `git worktree list` can enumerate what still exists
  *at the time someone runs it*, but it can't tell a later, fresh context which worktree belongs to
  *this* slice, and a worktree can be pruned before anyone thinks to check — the build notes are the
  one artifact the Clear is designed to preserve.
- Commits everything, then runs the preclear machine check and requires exit 0 before telling anyone
  it's safe to reset context.

### Manual procedure
1. `cp specs/templates/feature-spec/build-notes.md specs/date-slug/build-notes.md`
2. Fill all four sections — write "None." explicitly rather than deleting a heading with nothing to
   say.
3. Add an `[Unreleased]` entry to `CHANGELOG.md` in the terse style of existing entries.
4. Update any persistent doc affected.
5. `gh issue create` for every deferred item.
6. If Build ran in a worktree, name its path/branch in the build notes explicitly.
7. `git add` everything, commit.
8. `npm run sdd:preclear` — must exit 0. If it doesn't, fix exactly what it names; do not proceed on
   the strength of having *intended* to commit everything.
9. Only once it's 0, tell whoever is driving that it's safe to reset context (and, if applicable,
   switch to the review-stage model/session).

### Expected results
`sdd:preclear` exit 0, a clean working tree, a committed CHANGELOG diff, and build notes that are
actually informative — not just present.

### Troubleshooting and recovery
| Symptom | Likely cause | What to do |
|---|---|---|
| `sdd:preclear` fails on a missing heading | A heading was reworded or dropped instead of copied from the template | Copy the four headings verbatim from the template; content can say "None." but the heading text must match |
| `sdd:preclear` fails on CHANGELOG | The entry was never added, or was added then reverted | Add it now; it's a hard requirement, not optional documentation |
| `sdd:preclear` fails on a dirty tree | Something was edited after the last commit, or a generated file (e.g. a rebuilt index) changed | `git status`, commit or discard deliberately — never proceed to Clear with anything uncommitted |
| CI's CHANGELOG check fails on a PR that had it locally | Another PR merged first and moved this PR's base, so the diff against the new base no longer includes the CHANGELOG change | Re-diff against the new base and re-add if needed; this is why the instruction is to write it *before* opening the PR, immediately, not as an afterthought |
| Build happened in a worktree and nobody wrote its path down | Skipped step | Before anything else, `git worktree list` and write the path/branch into build notes now, while it's still discoverable — don't let a later stage inherit an invisible worktree |

### Where to investigate
`specs/templates/feature-spec/build-notes.md` for the exact required shape; the `sdd:preclear`
script's own source if its failure message is unclear about *why* something is being flagged.

### Decision points
None truly novel here — this stage's job is to make everything from Build/Spec explicit and
persistent, not to make new calls. The one judgment left to the operator: "informative, not just
present" build notes — the machine check cannot evaluate whether the content is actually useful to a
future reader, only whether the headings exist.

---

## Stage: Clear (pre-validation)

### Purpose
A hard reset between the session/context that built the change and the one that will judge it —
deliberately so the judge has no memory of the intent, only the artifact and the spec.

### Inputs
`npm run sdd:preclear` exit 0. Everything else is presumed already on disk.

### What happens behind the scenes
This is a manual, human-invoked action — an automated agent cannot trigger its own context reset.
Once triggered, the previous conversation's context is gone; only what's on disk (the repo, the
spec, the build notes) remains available to whatever picks the work up next.

### Manual procedure
1. Confirm (again) `npm run sdd:preclear` exits 0.
2. Confirm, as a human judgment call, that the build notes are actually informative, that every
   persistent-doc update landed, that every deferred item is a real issue, and — if applicable —
   that a worktree's path/branch is written into the build notes rather than left implicit.
3. Confirm `npm run kms:build-index` (or the project's equivalent index/catalog rebuild) has been
   run **last**, after every other edit in this pass, and the result committed — running it earlier
   and then editing a file afterward re-stales it.
4. Trigger the reset (e.g. `/clear`), and switch to whatever session/model is designated for the
   validation half of the loop.

### Expected results
A fresh session/context with no memory of the build, ready to load only the spec and the artifact.

### Troubleshooting and recovery
| Symptom | Likely cause | What to do |
|---|---|---|
| The index/catalog is stale again right after being rebuilt | Something was edited (e.g. a front-matter version bump) *after* the rebuild | Rebuild again, last, immediately before committing — this is a strict ordering requirement, not a one-time step |
| A committed index shows a "1-commit-behind" diff on every subsequent check | The index footer embeds the commit hash it was built from, so a freshly committed index can only ever cite its own parent | Expected — normalize/strip the footer before comparing (the machine checks already do this); don't chase it as real drift |

### Where to investigate
The preclear checklist itself (both the machine-checked items and the human-judgment items) is the
full list of what "ready to clear" means — there's no additional hidden state.

### Decision points
**This reset is always a deliberate human action, never something to automate away.** If
`sdd:preclear` fails, the choice is: fix what's missing, or explicitly and knowingly accept the
loss (rare, and should be a conscious decision, not a shrug) — never silently reset over a red
check.

---

## Stage: Validate

### Purpose
Gate 3, run from a **fresh context** with no memory of building the artifact. Check the artifact
strictly against `requirements.md` and `validation.md` — not against what the build notes *claim*
was done.

### Inputs
`requirements.md`, `validation.md`, and the artifact itself (the actual code/config on the branch).
`build-notes.md` is read only as *supporting context* — where to look, what was deliberately
deviated — never as a substitute for independently checking. If the notes and the artifact disagree,
**the artifact is the fact**.

### What happens behind the scenes
- Runs a fast local pre-flight: lint, format check, typecheck, unit tests, build.
- Does **not** fully trust local format/lint results on a checkout whose line-ending handling can
  diverge from CI's (see Global gotchas) — verifies against the actual committed blob before
  treating a flagged file as real drift.
- If the slice touches documentation that feeds a separate build pipeline not covered by the fast
  local suite (in this repo: the internal KMS docs site), runs that pipeline's real build locally
  rather than trusting the fast suite to have caught it.
- Walks **every row** of `validation.md`, not just the generic lint/test/build commands. A row that
  genuinely can't be checked in this environment is reported as **unverified, with the reason** —
  never silently marked passing.
- **Treats each validation row's literal check as a proxy, not the ground truth** — checks the
  requirement's actual wording against what the check actually tests. Concretely, a check can:
  - be **too broad** (a bare-word grep matching a comment/rationale that *explains* an absence,
    rather than a real occurrence);
  - be **too narrow or misdirected** (checking a file that no longer contains the relevant logic
    because it moved during Build; asserting an exact match count that doesn't account for the
    code's own explanatory comment mentioning the same string);
  - assert an implementation detail the requirement never actually specified (e.g. exact parameter
    *order*, when the requirement only asked that a value be an explicit parameter *somewhere*).

  None of these are code defects — they're specification/check mismatches, and the right response is
  to reason from the requirement's actual prose, not to blindly trust or blindly distrust the
  command's exit code.
- For UI changes: verifies against rendered output (compiled CSS, rendered HTML, a real screenshot)
  — never from a code read-through alone.
- For anything touching a live external system (a database, a third-party API), verifies against a
  **live** instance where the requirement actually claims live behavior, not just a mock/unit test —
  and confirms, before starting, that the environment being checked against is actually the one the
  artifact is running against (see Global gotchas' config-precedence point).
- If a requirement needs a migration applied to a shared environment before it can be exercised,
  applies that migration explicitly first — it does not happen automatically just because the branch
  exists.
- Once pushed, treats the **actual CI result** as ground truth — never reports "should pass CI"
  as equivalent to "passed CI."

### Manual procedure
1. Confirm this really is a fresh context/session with no memory of the Build that produced this
   artifact. If it isn't, say so — the whole point of this stage is independence from the builder's
   intent.
2. Load `requirements.md` and `validation.md`. Skim `build-notes.md` once for context, not as
   evidence.
3. Run the local fast pre-flight (lint/format/typecheck/test/build).
4. For any flagged formatting/lint issue on an unmodified file, diff the actual committed blob
   before trusting the local tool over CI.
5. If docs/specs were touched and a separate docs-site build exists, run that build for real,
   locally, before trusting the fast suite.
6. Walk every row of `validation.md` in order. For each: run the literal check, then read the
   requirement's actual sentence and ask whether the check's result actually proves or disproves it.
   Mark each row Pass / Fail / Unverified-with-reason.
7. For UI rows: actually render it (browser, screenshot, or at minimum compiled output) — don't sign
   off from source alone.
8. For DB/live-system rows: confirm which environment you're actually pointed at, apply any pending
   migration the row needs, exercise it live, and record what was actually observed.
9. Push (if not already), then poll the **real** CI check for this PR/commit — not the mere fact
   that it was pushed — and treat that result, not local output, as the final word for Gate 3.

### Expected results
Every `validation.md` row resolved to Pass, Fail, or explicitly Unverified-with-a-stated-reason; a
green real CI run on the pushed commit.

### Troubleshooting and recovery
| Symptom | Likely cause | What to do |
|---|---|---|
| A DB-touching row throws a constraint violation that looks like a code defect | The shared environment's schema is one migration behind what this branch adds — CI only applies migrations at merge, not before | Apply the branch's migration to the target environment explicitly (its direct/unpooled connection), then re-run the row |
| A grep-based validation row "fails" against code that's actually correct | The check matches a comment/rationale explaining a deliberate absence, not a real occurrence | Re-read the requirement's actual text; if the check is the problem, note that as a spec-wording finding rather than reporting a false code defect (and don't quietly loosen the check without saying so) |
| A grep-based row "passes" when it shouldn't | The check is looser than the requirement (e.g. matches any occurrence of a word rather than a specific construct) | Same treatment — flag the check/requirement mismatch, verify the actual property some other way (a real test, direct inspection) |
| Local lint/format flags files nobody touched | Windows line-ending rewrite on checkout, diverging from Linux CI | Diff the committed blob directly; trust CI |
| A plain local dev server shows a DB-touching feature silently broken/blank | The plain local dev server can't load whatever runtime-specific driver the deployed environment needs (in this repo: Prisma's WASM engine under `next dev`) | Use the project's real local-runtime-equivalent command (in this repo: `npm run preview`) for anything that touches the database |
| A docs/spec change passes the fast local suite but the operator suspects a separate doc pipeline exists | The fast suite doesn't build every downstream doc pipeline | Run that pipeline's actual build locally before considering it verified |
| CI shows "pending" for an implausibly long time with all visible steps green | A status-reporting-layer degradation, not an actually-stuck job (see Ship section for the detailed trap) | Don't treat "still pending" as evidence the job is still running — check the run's own API/log directly |
| The spec itself looks wrong once you try to validate against it | A genuine design defect in the requirement, not an artifact defect | Say so explicitly. This is a Spec-stage problem — go back to Spec, don't patch around it under Fix |

### Where to investigate
`validation.md` and `requirements.md` are the whole authority; `build-notes.md` for *where to look*
only; the actual CI run's logs/API (not just a UI's summary badge) for the real Gate 3 verdict; any
separate build pipeline's own build output for anything the fast suite doesn't cover.

### Decision points
**If the spec itself is wrong, stop and say so rather than validating around it.** Conforming to a
bad requirement produces a slice that passes and is still broken. Whether a found issue is "the
code is wrong" (→ Fix) or "the spec is wrong" (→ back to Spec) is a judgment call every failing row
requires — get it right at this stage, because Fix explicitly assumes the spec is correct and only
the artifact needs to change.

---

## Stage: Fix

### Purpose
Correct what Validate found — at the root cause, not by adjusting the check until it passes.

### Inputs
Validate's findings: which rows failed, and why.

### What happens behind the scenes
- Fixes the actual defect. If a requirement can't be proven because the code isn't *shaped* to allow
  it (e.g. a function resolves its dependencies internally instead of accepting them as parameters,
  so it can't be exercised outside a request), the reshape is the fix — not a workaround.
- Distinguishes a real fix from a disguised redesign: if correcting this properly requires a **new
  decision** rather than a correction of an existing one, that's out of scope for this stage — it
  goes back to Propose/Spec, not improvised here under validation-mode pressure.
- Updates `build-notes.md` with what changed and why, and the CHANGELOG if the fix changed any
  user-observable behavior.
- **Loosening a `validation.md` row is only correct when the row itself was actually wrong** (per
  Validate's own finding) — and if that's what's happening, it must be stated explicitly as "the
  check was wrong, here's why," never done silently.

### Manual procedure
1. For each failing row, determine root cause — is the code wrong, or is the check wrong?
2. If the code is wrong: fix it, reshaping for testability if that's what's blocking verification.
3. If the check was wrong: fix the check, and say explicitly that's what you're doing and why.
4. If the fix reveals a genuine new design decision is needed: stop, say so, and route back to
   Propose/Spec rather than improvising it here.
5. Update `build-notes.md` and the CHANGELOG (if behavior changed).
6. Commit.
7. Go back to **the top of Validate** — re-walk every row, not just the one that failed. A fix can
   break something that previously passed.

### Expected results
Every previously-failing row now passes on a full re-walk of `validation.md`, with no new
regressions in previously-passing rows.

### Troubleshooting and recovery
| Symptom | Likely cause | What to do |
|---|---|---|
| A commit here gets blocked by the spec-before-code pre-commit hook, even though a spec already exists for this branch | The hook only recognizes a *new* `requirements.md` on the branch — it can't tell "this corrects an already-approved spec" from "no spec exists" | Use the hook's documented escape hatch (e.g. `git commit --no-verify`) and say so explicitly in the commit message and to whoever's reviewing — don't silently bypass, and don't invent a throwaway spec file just to satisfy the heuristic |
| The "fix" keeps growing in scope | It's actually a redesign in disguise | Stop. Route back to Propose/Spec rather than continuing to improvise under validation pressure |

### Where to investigate
Validate's own findings (which rows, which reasons) are the whole input; there's nothing new to
discover here beyond what Validate already surfaced.

### Decision points
**"Fix the code" vs. "fix the check" vs. "this needs a new decision"** is the central judgment call
of this entire stage, made explicit every time rather than defaulted silently to whichever is
easiest.

---

## Stage: Ship

### Purpose
Get a validated, documented change through branch → PR → CI → merge → deploy, deliberately — this is
the part of the loop most prone to silent drift (a merge landing before a fast-follow commit, a
promotion issue being auto-closed wrongly, a stuck CI check being misread).

### Inputs
A branch with validated, committed work and an already-written CHANGELOG entry.

### What happens behind the scenes
- Branches off a **freshly fetched** base — never a stale local copy that might already be behind or
  merged.
- Pushes the complete logical unit *before* opening the PR — doesn't iterate live against CI on an
  already-open PR, because a merge can land within seconds of opening.
- Opens the PR referencing its issue with the closing keyword.
- **Waits for the real CI result**, polling correctly — a naive check against a multi-line status
  output can misread "still running" as done, or vice versa.
- Gets **explicit human confirmation before every merge and every promotion** — a prior approval for
  one merge is never blanket permission for the next one, because merging (and especially a
  promotion that triggers a real deploy) is hard to reverse and visible to others.
- After merging, confirms the actual deploy workflow completed — never infers success from the merge
  alone.
- If this repo separates a staging merge from a production promotion: the promotion is its **own**
  deliberate PR, opened only once the staging PR's own CI is green — never a rubber stamp on the
  first merge.
- Moves the issue to **In Review** on merge to the non-production branch (never `Done` yet).
- If a promotion PR closes multiple issues, repeats the closing keyword **per issue** — most
  trackers only honor the closing keyword for the *first* issue in a comma-separated list, silently
  leaving the rest open with no warning.
- If a worktree was used for Build, removes it once its branch has actually merged (confirms the
  merge and a clean worktree status first).

### Manual procedure
1. `git fetch origin base-branch`; branch from `origin/base-branch`, not a local copy.
2. Push the complete unit of work.
3. `gh pr create --title "..." --body "Closes #NN ..."` (matching existing conventions).
4. Poll CI correctly: `until ! gh pr checks N | grep -q "pending"; do sleep 5; done` — but see the
   troubleshooting row below before trusting a long "pending" at face value.
5. Get explicit confirmation, then merge.
6. If a separate production promotion exists: open that PR only after the first merge's CI is green,
   get separate explicit confirmation, then merge it too.
7. If it closes multiple issues: repeat the closing keyword once per issue, never a single
   comma-separated list.
8. Confirm the deploy workflow(s) actually completed (check the actual run, not just the merge).
9. Move the issue(s) to In Review (staging) or let auto-close to Done (production) as appropriate.
10. If a Build worktree exists and its branch merged: confirm clean, then remove it.

### Expected results
A merged PR, a confirmed-green real CI run, a confirmed-completed deploy, correct board status, and
(if applicable) no leftover worktree.

### Troubleshooting and recovery
| Symptom | Likely cause | What to do |
|---|---|---|
| `gh pr checks` shows "pending" far longer than any run has ever taken, even though every visible step looks green in the UI | A status-reporting layer (e.g. the platform's API/GraphQL layer) can degrade independently of the actual job runner — the job finishes but its status never gets written back | Don't trust "still pending" as proof of "still running." Check the run directly via its own API/log (e.g. `gh run view run-id --json status,conclusion`), and check **every** relevant status-page component, not just the one that looks most related |
| A promotion PR shows a merge conflict in append-only doc files (a changelog, an index) even though the source branch is a strict superset of the target | An earlier promotion was **squash-merged**, breaking the ancestor chain those files' history depends on, so a later regular merge computes a bogus 3-way diff against a stale merge-base | Confirm with a direct diff between the two branches that no real content differs; if so, resolve with a content-identical reconciliation merge (verify the diff between it and one side is empty before pushing) rather than treating it as a real conflict. Fix upstream: promotion PRs should always use a regular merge, never squash |
| A closing keyword accidentally closed an issue that was supposed to stay open | The closing-keyword scanner reads **every commit message** landing on the default branch, not just the PR's own title/body — including a commit that merely *quotes* the forbidden phrase (e.g. while explaining a past mistake) | Reopen the issue immediately with a comment explaining what happened, correct the board status back. Going forward: never write a closing keyword immediately adjacent to an issue number that must stay open, anywhere — not in a body, not in a commit message, not inside a quotation |
| A PR closes only the first of several comma-separated issues on merge | Most trackers only honor the closing keyword for the first reference in a list | Repeat the keyword per issue explicitly (`closes #A, closes #B`), never a single list |
| A fast-follow commit is stranded outside an already-merged PR | The PR merged faster than expected (can happen within seconds of opening) | Don't force-push or rewrite history to retroactively include it — open a tracking issue and land it as its own proper follow-up |
| `gh` returns errors or seems to hang across multiple commands | Could be genuine outage on the platform's side, not a local/auth problem | Check the platform's own status page **before** blind-retrying, especially near a production merge gate — retrying during a real outage wastes time and can create races once service resumes |

### Where to investigate
The actual CI run's own log/API, the deploy workflow's own run log, `gh pr view n --json
closingIssuesReferences` (useful but **not sufficient by itself** — it doesn't see every commit
message in the merged set, only the PR's own body/title) plus a direct read of every commit message
about to land, and the platform's status page for anything that looks like unexplained flakiness.

### Decision points
**Every merge and every promotion is an explicit-confirmation point, every single time** — never
inferred from an earlier approval, never automated past. Whether a stuck CI check is "actually still
running" vs. "done but not reporting" is a decision requiring direct evidence (the run's own log),
not an assumption in either direction. Whether history may be rewritten to fix a stranded commit is
never a retry-until-it-works decision — the safe path (a new follow-up PR) is always available and
should be preferred over any rewrite.

---

## Stage: Release

### Purpose
Gate 5, human validation before release (`#1806`). Every `staging` → `main` promotion carries a
release-notes file, staging checks run by a person with results recorded in a release issue, and
the owner's approval of the production run linking that issue. Authoritative procedure:
`specs/sdd-workflow.md` → **Release**. Worked example: `releases/2026-12-07-0038093.md` and
release issue #1807.

### Inputs
Everything merged to `staging` since production's commit; each slice's `## Staging checks` in
`validation.md`; the three production hosts' `/api/health`.

### What happens behind the scenes
- `npm run release:notes` (`scripts/release-notes.ts`, logic in `scripts/release-notes-lib.ts`)
  reads `commit` from `/api/health` on aheed.merqify.com, srimart.merqify.com and
  www.aheedfoodcentre.co.uk, stops if any is unreadable or they disagree, then reads git only:
  first-parent commits to `origin/staging` (a promotion merge is expanded into the commits it
  brought), PR and issue numbers, slice folders, CHANGELOG lines added, and risky paths. It writes
  `releases/<date>-<sha>.md` from `specs/templates/release-notes.md`, marking judgement sections
  `TODO(release)`.
- `-- --check <file>` exits 1 on a `TODO(release)`, a cited test path missing at `to`, an omitted
  commit, an empty `release-issue`, or a secret key followed by a value.
- `gates.yml`'s Gate 5 step runs that check on PRs into `main` only, over
  `origin/main..<PR head>`. The commit that adds the release file (touching only `releases/`,
  `CHANGELOG.md` and the two KMS-generated files `kms:check-generated` makes it re-index) is
  exempt from the omitted-commit rule (#1816).
- `sdd:audit` reports a promotion merged on or after `GATE5_FROM` that no `releases/*.md` names in
  `promotion`, with the same carry-forward rule as roadmap rows.

### Manual procedure
1. `git fetch origin`, then `npm run release:notes`.
2. Fill every `TODO(release)`; run `npm run release:notes -- --check releases/<file>.md` until the
   only problems left are `release-issue` and nothing else.
3. `npm run release:notes -- --issue releases/<file>.md > <scratch>/body.md`, then
   `gh issue create --title "Release <date>: …" --body-file <scratch>/body.md`. Put the number in
   `release-issue`; `--check` now exits 0.
4. Merge the file to `staging` by a small docs PR (with a CHANGELOG line).
5. The owner (or whoever they name) runs the staging checks and records evidence in the issue.
6. Open the promotion PR; fill `promotion` in the next docs PR.
7. The owner merges with `--merge` and approves `production-release`, pasting the issue link.
8. Run and tick the post-release checks; close the issue.

### Expected results
Gate 5 green on the promotion PR; every staging-check box ticked with a comment; the approval
comment on the production run links the issue; `/api/health` reports the merge commit on all three
hosts.

### Post-ship sanity checks (release tooling)

Last run: 2026-12-08, steps 1–4, against `origin/staging` = `7514d229` (also posted on `#1806`).
Steps 5–7 run at the next promotion.

1. `git fetch origin && npm run release:notes -- --stdout`
   *Expected:* `production is at <sha> on all 3 hosts`, then a draft listing every unpromoted
   commit with its PR. (2026-12-08: `0038093`; 2 commits, #1811 and #1812; 13 `TODO(release)`.)
2. `npm run release:notes -- --check releases/2026-12-07-0038093.md`
   *Expected:* `✓ … is ready`.
3. `npm run sdd:audit`
   *Expected:* the "release files" section names each promotion since `GATE5_FROM` as cited, or
   reads `none merged yet`. No release-file gap.
4. A PR into `main` without a finished release file.
   *Expected:* `docs-gates` fails at Gate 5. The log names only the commits that are actually
   unpromoted. (2026-12-08: throwaway PR #1813, closed unmerged, reported
   `omits commit 3abd9a4b` and `7514d229`.)
5. At the next promotion, `npm run release:notes` (SC-1).
   *Expected:* it names the production commit, lists every slice, and puts `TODO(release)` only in
   the judgement sections.
6. Open the promotion PR before the file is finished (SC-2).
   *Expected:* Gate 5 fails. It passes once the finished file, with `release-issue` filled, is
   merged to `staging`.
7. Someone who did not build the release runs the staging checks from the release issue alone
   (SC-3).
   *Expected:* every check is recorded, and anything they had to ask is noted in the issue.

### Troubleshooting and recovery
- **Gate 5 lists commits that are already in production, or finds no release file although one
  changed**: the CI clone has turned shallow. Gate 5 needs the full history to find where `main`
  and `staging` meet, because `main`'s tip is a promotion merge that `staging` does not contain.
  Any `git fetch --depth` in `docs-gates` breaks it; Gate 4 used to fetch with `--depth=1`, found at
  `#1806`'s validation. `tests/release-notes-gate.test.ts` now fails on a depth-limited fetch in
  that job.
- **"production hosts disagree"**: a deploy is mid-flight or one job failed. Wait, or pass
  `--from <sha>` once you know which commit is really live.
- **"omits commit …"** after the file merged: something else landed on `staging` since. Add it to
  the file (and its checks) by another docs PR.
- **"cannot resolve the range"** locally: `git fetch origin`.
- **The Gate 5 step itself is wrong**: it only affects PRs into `main`. Reverting the step restores
  the old path; follow the release notes by hand meanwhile, as for #1807.

### Where to investigate
`scripts/release-notes-lib.ts`, `tests/release-notes.test.ts`, `tests/release-notes-gate.test.ts`,
the `docs-gates` job log.

### Decision points
Whether a release is ready is the owner's call, recorded by the approval. A failed staging check
goes to Fix like any other failure; never tick a box that did not pass.

---

## Stage: Document (final)

### Purpose
The durable record of what actually shipped and what validation actually proved — written *after*
Ship, so it can supersede the build notes' pre-ship intent with verified reality where the two
disagree.

### Inputs
Everything from Ship (the merged PR(s), the confirmed CI/deploy results) plus whatever Validate
actually observed live (which is often more than anyone predicted at Build time).

### What happens behind the scenes
- Rebuilds any generated index/catalog and re-validates its own metadata. **The index will always
  trail the slice it documents by one commit**, because its own footer records the commit it was
  built from — this is expected, not a defect to chase.
- Reconciles documentation with what validation *actually found* — live verification routinely
  surfaces things no amount of pre-ship writing would have predicted; those become both doc
  corrections and freshly tracked issues here, not left as undocumented tribal knowledge.
- Updates the roadmap/change-log with a row citing the slice's spec path, and — separately — a row
  citing any promotion PR by number, matching the existing rows' style. **This is exactly what the
  audit machine check verifies at the next Orient** — run it here and confirm exit 0 rather than
  leaving a gap for the next loop to discover.
- Reconciles the delivery board (status only) — every issue for this slice should now be In Review
  (staging-merged) or Done (production-promoted), and anything newly deferred should be on the board
  with a Phase.
- Records anything the loop itself taught — a new trap, a new diagnostic trick — into the process
  doc(s), while it's still cheap to write down. (This runbook is exactly that kind of record.)

### Manual procedure
1. Rebuild the index/catalog (`npm run kms:build-index` in this repo) and re-validate front-matter
   (`npm run kms:validate`).
2. Compare what Validate actually found (including anything unexpected) against what the spec and
   build notes predicted; write the corrections and file the new issues.
3. Add the roadmap/change-log row(s): one for the slice's build+merge, one for any promotion,
   matching the existing entries' tone and level of detail.
4. `npm run sdd:audit` — confirm exit 0 before considering this stage done.
5. Reconcile the board: `gh project item-list id --owner owner --format json`, compare against
   what actually merged/promoted, correct any status that's out of sync (see the observed example
   in "The delivery board" above).
6. File issues for anything still deferred — never leave it as a comment or an assumption.
7. If this loop taught something new (a trap, a fix, a diagnostic technique), add it to the process
   doc / this runbook now.
8. Tell whoever's driving to switch to the next loop's designated model/session, **then** trigger the
   second Clear.

### Expected results
`npm run sdd:audit` exits 0. The board matches reality. The roadmap/change-log has both a build row
and (if applicable) a promotion row, each citing the actual path/PR number. Any new deferred item is
a tracked issue.

### Troubleshooting and recovery
| Symptom | Likely cause | What to do |
|---|---|---|
| `sdd:audit` still fails after this stage | A row was written but doesn't cite the literal path/PR-number string the audit looks for (prose mentioning the slice by name isn't enough) | Re-check the audit's exact matching rule (see "sdd:audit — exact mechanics" above) and fix the row's wording, not just its presence |
| A promotion's row can't be written yet | The promotion happened *after* the roadmap doc was last edited in this same pass | Expected — the audit itself treats this as "pending carry-forward," not failing; write the row on the *next* slice's branch instead of forcing an empty doc-only PR now |
| The board still shows issues as Backlog/In Progress after they're clearly merged/promoted | Manual reconciliation step was skipped (see the observed live example in "The delivery board" section) | Walk every issue this slice touched and correct its status by hand — nothing does this automatically |
| A doc-only reconciliation commit can't be pushed | Gate 4's CHANGELOG-diff check has no exception for a docs-only carry-forward commit | It still needs its own (small) CHANGELOG entry to be pushable — write one, however minor |

### Where to investigate
`sdd:audit`'s own output (it names exactly which slice/promotion is missing a row); the roadmap
doc's existing rows for the expected tone/format to match; the board's raw JSON output compared
directly against `git log`/`gh pr list` for ground truth.

### Decision points
Whether something newly discovered during live validation rises to "needs its own tracked issue" is
usually not ambiguous (if it's deferred or incomplete, it needs one) — but whether it's a big enough
finding to also warrant a runbook/process-doc update (vs. just a one-off note in this slice's own
docs) is a judgment call; when in doubt, write it into the shared process doc, since a lesson that
only lives in one slice's history is a lesson the next person has to relearn.

---

## Stage: Clear (post-documentation)

### Purpose
Close the loop. Second hard reset, this time returning all the way back to Orient for the next
piece of work.

### Manual procedure
1. Confirm committed (or deliberately, explicitly carried forward as noted work for the next
   branch): final documentation, the index rebuild, the roadmap update, and every deferred item as a
   tracked issue rather than a memory.
2. Switch whatever model/session is designated for the next loop's Orient/Propose/Spec/Build half.
3. Trigger the reset.
4. Land in Orient — treat it as a genuine re-entry, reading the repo rather than assuming continuity
   with a conversation that no longer exists.

### Decision points
Same as the first Clear: never reset over something incomplete without a conscious, explicit
decision to accept that loss.

---

## Scaling the loop to the size of the change

The full loop — two hard resets, a model/session switch — is for a real **slice** of work. A
one-file correction (a typo, a stale doc line, a genuinely one-line fix) should go straight
Build → Ship, with a CHANGELOG entry and no resets at all. This is worth stating explicitly, because
a process that charges slice-sized ceremony for a one-line fix is a process people learn to route
around entirely rather than scale down deliberately.

---

## Consolidated troubleshooting knowledge base

Symptom → likely cause → what to check → resolution. Ordered by where in the loop it's most likely
to first appear, deduplicated against the per-stage tables above (fuller detail lives in the
relevant stage's own section).

| Symptom | Where it shows up | Likely cause | Resolution |
|---|---|---|---|
| A generated index/catalog is stale | preclear, CI | Content edited after the index was last rebuilt | Rebuild **last**, immediately before commit, after every other edit |
| CHANGELOG diff check fails on push/PR | build-notes, Ship, CI | Entry never added, or added then reverted, or the PR's base moved after another PR merged first | Add/restore it immediately before the base can move again |
| Working tree "dirty" at preclear | build-notes | An edit (including a generated-file rebuild) wasn't committed | `git status`, commit or deliberately discard — never proceed uncommitted |
| A slice's work isn't found by any check run from the main checkout | Orient, Validate | Build happened in an isolated worktree, and nothing pointed later stages at its path | `git worktree list`; if build notes don't name the path, that's itself the defect to fix |
| Local lint/format flags untouched files | Validate | Local line-ending handling diverges from CI's | Diff the actual committed blob; trust CI over local |
| A DB-touching check throws a constraint/schema error that looks like a code bug | Validate | The shared environment is a migration behind this branch | Apply the branch's pending migration to that environment first, then re-check |
| A live check silently validates against the wrong environment | Validate | More than one config source exists with a defined precedence, and the operator didn't confirm which one is actually in effect | Confirm the effective target explicitly before starting, not after a confusing result |
| A grep/text-based validation check gives a misleading pass or fail | Spec, Validate | The check matches (or fails to match) based on wording/comments rather than the actual construct the requirement cares about | Re-read the requirement's literal text; fix the check to target the real construct, and say explicitly if the check itself was the defect |
| A docs/spec-only change passes the normal CI gate but breaks on the very next push | Validate, Ship | A separate downstream build (e.g. an internal docs-site build) isn't covered by the fast/normal CI gate | Run that pipeline's real build locally before considering docs changes verified |
| `gh pr checks` reports "pending" implausibly long with all visible steps green | Ship | A status-reporting layer degraded independently of the actual job | Check the run's own log/API directly; check every relevant status-page component, not just one |
| A promotion PR shows a false merge conflict in append-only doc files | Ship | An earlier promotion was squash-merged, breaking the ancestor chain | Verify no real content differs, then resolve with a content-identical reconciliation merge; avoid squash-merging promotions going forward |
| An issue that should stay open gets auto-closed | Ship | A closing keyword appeared anywhere in a landing commit message — including inside a quotation | Reopen with an explanatory comment, fix board status; never write a closing keyword near a protected issue number, anywhere, ever |
| Only the first of several comma-listed issues closes on a promotion merge | Ship | Trackers typically only honor the first reference in a comma-separated closing-keyword list | Repeat the keyword once per issue |
| The delivery board's status contradicts what's actually merged/promoted | Orient, Document (final) | The board reconciliation step for a prior slice was skipped | Compare board output directly against `git log`/`gh pr list`; correct by hand — nothing does this automatically |
| `sdd:audit`-equivalent reports a documentation gap | Orient | The previous loop's final Document stage never fully landed | Fix on the **current** branch, not as a deferred note — this is the one check that runs after everything else |
| Repeated `gh`/API failures right before a production-facing action | Ship, Orient | Could be a genuine platform outage, not a local problem | Check the platform's status page before blind-retrying, especially near a production gate |

---

## Decision-point summary

Situations with no universally correct automated answer, gathered from every stage above. In each
case: gather the stated evidence, then make (or explicitly request) a human decision — don't default
silently to whichever branch is easiest.

| Decision | Evidence to gather first | Options | Never do |
|---|---|---|---|
| Is this a routine change or a real fork requiring explicit sign-off? | Is there more than one defensible approach, or a missing input only a human can supply? | State the one-line plan and proceed / stop and ask, naming alternatives | Guess an answer to a genuine fork and proceed silently |
| Is a failing validation row a code defect or a check defect? | The requirement's literal text vs. what the check literally tests | Fix the code / fix (and disclose) the check | Silently loosen a check to make it pass without saying so |
| Is a needed correction really a fix, or a redesign? | Does it require a new decision, or just correcting an existing one? | Fix in place / stop and route back to Propose-Spec | Improvise a new design decision inside the Fix stage |
| Is it safe to merge / promote right now? | Real, confirmed-green CI; explicit human confirmation | Merge / wait | Merge on an inferred "should be fine," or treat a prior approval as covering this merge too |
| Is a stuck-looking CI check actually stuck? | The run's own log/API, not just a summary badge; the platform's status page | Wait longer / escalate as a reporting-layer issue, not a job failure | Cancel or retry based on a UI badge alone |
| Should history be rewritten to include a stranded commit? | Whether the PR already merged | Open a clean follow-up PR | Force-push or rewrite already-merged history |
| Is a merge conflict in append-only doc files real? | A direct diff between the two branches' actual content | Reconciliation merge (if content-identical) / a real merge resolution (if not) | Assume it's real without diffing first, or force through with a hard override |
| Should a genuinely destructive git operation proceed? | `git status` output, what's actually in the working tree | Stash/commit first, then proceed / stop and ask | Run a discard-capable command without checking what's there first |
| Is this newly-learned trap worth adding to the shared runbook, or just this slice's own notes? | Would the next unrelated slice hit the same thing? | Add here (shared) / leave slice-local | Let a transferable lesson live only in one slice's history |

---

## Adding a vendor host (#1198)

**Read this before editing `wrangler.toml`.** Omitting a host is destructive, not inert.

Every vendor host is its own `custom_domain = true` route block in `wrangler.toml`, two per
environment. A `wrangler deploy` that does **not** declare a host which already has a custom domain
**tears that custom domain down** — so the file is load-bearing for vendors that are already
trading, and a hand edit that drops a line takes a live storefront offline.

`scripts/verify-worker-routes.ts` is what makes that non-silent. Both deploy workflows run it after
`prisma migrate deploy` and before `wrangler deploy`, and it **fails the deploy** when a
`VendorDomain` row has no matching route for that environment.

### Procedure

1. **Provision the vendor** (writes the `VendorDomain` row, among others):

   ```bash
   npx tsx scripts/provision-vendor.ts <manifest.json>
   ```

2. **Generate the route block** for each environment and paste it into `wrangler.toml`. Do not
   hand-author it:

   ```bash
   npx tsx scripts/verify-worker-routes.ts --env staging --write
   npx tsx scripts/verify-worker-routes.ts --env production --write
   ```

   `--write` emits every routable host, so the output is the complete block rather than just the
   new line — which is what stops an edit from dropping an existing host.

3. **Check it locally** before opening the PR:

   ```bash
   npx tsx scripts/verify-worker-routes.ts --env staging
   ```

4. **PR to `staging`, then the promotion PR to `main`**, per the branch strategy. The host is live
   only after the environment it belongs to has deployed.

### Reading its output

- `FAIL … have no route` — a trading vendor is unrouted. Deploying would leave it unreachable. Fix
  with step 2.
- `WARNING … is routed but has no VendorDomain row` — not a failure. A host may legitimately be
  declared ahead of its vendor row, which is the order SriMart's was populated in. If the vendor
  does exist, the pattern is stale and should be removed — carefully, see the tear-down note above.
- Hosts carrying a port or ending in `localhost` are ignored, because the dev seed writes
  `localhost:8787` and `srimart.localhost:8787` as real `VendorDomain` rows.

**Why this is not data-only, and why a wildcard route was rejected:** ADR-004's 2026-10-21
implementation note. The short version is that Worker Custom Domains cannot be wildcards, and a
wildcard route plus Universal SSL each cover only one subdomain label, while
`staging.aheedfoodcentre.nocaped.com` is two deep.

## Staging regression suite (#440)

Five critical journeys, run by Playwright in Chromium, on all three staging hosts:

- `aheed-staging.merqify.com`
- `srimart-staging.merqify.com`
- `staging.aheedfoodcentre.co.uk`

The journeys are:
1. search and add to basket
2. guest checkout paid on Stripe's test-mode page
3. signed-in checkout, then the order under the account
4. guest order lookup, found and refused
5. staff finding the order and moving it on one step

On SriMart only, Aheed's staff account is also refused SriMart's order queue.

The spec is `specs/2026-12-28-staging-e2e-suite/`. The target list is `e2e/hosts.ts`, and anything
not in it is refused, every production host included.

### What runs, where and when

One reusable workflow, `.github/workflows/staging-e2e.yml` (job `suite`), has two callers:

- **After every staging deploy:** job `e2e` in `deploy-staging.yml`, after `deploy` and
  `deploy-afc`. A red run rolls nothing back. It is the record, and the early warning.
- **On every promotion PR into `main`:** job `staging-e2e` in `gates.yml`. Its check is
  **`staging-e2e / suite`**, required by the `protect-main` ruleset. It's skipped on PRs into
  `staging`, because the staging hosts don't run a feature branch's code.

Each run does the following, in order:
1. Waits up to 20 minutes for all three hosts' `/api/health` to report the expected commit.
2. Creates or reconciles the e2e accounts (`scripts/e2e-accounts.ts`).
3. Deletes earlier e2e orders (`scripts/e2e-cleanup.ts`).
4. Runs the suite.
5. Deletes this run's orders, even after a failure.
6. Uploads the Playwright report as the `playwright-report` artifact.

Runs share one concurrency group, `staging-e2e`, so a deploy run and a promotion run never touch
each other's orders.

**What the suite writes, and only on staging:**
- **Accounts:** `e2e-customer@example.com`, plus `e2e-staff-<vendorSlug>@example.com` with a
  `STAFF` role. No account gets `ADMIN`, and the demo accounts are never touched.
- **Orders:** guest orders use `e2e-guest-<runId>@example.com`, and signed-in orders belong to the
  e2e customer. All of them are deleted after the run.
- **Stock:** a `TRACKED` product's stock is added back, except for orders already `CANCELLED`,
  whose stock the app itself restored.
- **Addresses:** saved addresses on the e2e customer's account are kept.
- **Stripe:** test-mode payments stay in Stripe.

Both scripts, and the setup step's database read, refuse a database host that isn't in
`E2E_DB_HOSTS` (`scripts/lib/e2e-db-guard.ts`). There is no override.

### Running it locally

Set these variables, then run `npm run e2e`. Never paste their values anywhere.

| Variable | Where it comes from |
|---|---|
| `E2E_ACCOUNT_PASSWORD` | `secrets/e2e-staging.vars` in the main checkout, the same value as the `staging` environment secret |
| `E2E_DB_HOSTS` | the same file. It lists the two staging database hosts, comma-separated |
| `DIRECT_URL` | `secrets/merqify-staging.vars` (shared cell) |
| `AFC_DIRECT_URL` | `secrets/afc-staging.vars` (Aheed Food Centre cell) |

Before running, check each variable's host one at a time (`CLAUDE.md`, "Config & secrets"), then
run these steps in order:

```bash
npx playwright install chromium        # once per machine
npx tsx scripts/e2e-accounts.ts add --db-env DIRECT_URL
npx tsx scripts/e2e-accounts.ts add --db-env AFC_DIRECT_URL
npx tsx scripts/e2e-cleanup.ts --db-env DIRECT_URL
npx tsx scripts/e2e-cleanup.ts --db-env AFC_DIRECT_URL
npm run e2e
npx tsx scripts/e2e-cleanup.ts --db-env DIRECT_URL      # always, after the run
npx tsx scripts/e2e-cleanup.ts --db-env AFC_DIRECT_URL
```

In Git Bash, prefix commands with `MSYS_NO_PATHCONV=1`. Otherwise path-looking arguments get
rewritten (`CLAUDE.md`, "Windows shell").

### Reading a red run

1. Open the failed run, then the `suite` job. The `github` reporter annotates the failing test,
   and the log names the host project (`[aheed]`, `[srimart]` or `[afc]`).
2. Download the `playwright-report` artifact and open `index.html`. A test that failed and was
   retried carries a trace (`trace: on-first-retry`). Open it to see each step's page.
3. A failure in the Stripe steps that started on a date when nothing in this repository changed
   usually means Stripe changed its hosted page. Every Stripe selector is in
   `e2e/support/stripe-checkout.ts`.
   - **Stripe shows GitHub's runners a different page from a local run.** The runners are in the
     US, so they get a US-dollar toggle, a US billing country with ZIP, and Link opt-in, and no
     "Card" button (`#1945`). A Stripe fix that passes locally proves nothing about CI. Check it
     against the run's trace.
   - **Never wait for `networkidle` on Stripe's page.** It keeps polling, and the wait has no
     timeout of its own, so it hangs until the test times out.
4. `Require the suite's secret and variable` failing means the `staging` environment lost
   `E2E_ACCOUNT_PASSWORD` or `E2E_DB_HOSTS`. That's an owner fix (below).
5. `Wait for every staging host…` failing means a host never reported the commit. Check that
   host's deploy job and its `/api/health` first, before suspecting the suite.
6. **Journey 2 is "flaky" on SriMart or Aheed, because the first attempt never reached Stripe.**
   Until `#1949` this happened on every run, and it should not happen any more. The two hosts
   share one database, and their checkouts run together. `placeOrder`'s serializable transaction
   aborted one of them ("write conflict or a deadlock"), and that shopper saw a blank page.
   - **Since `#1949`** (staging `b13b6ad`, 29 Dec 2026), `placeOrder` retries the transaction up
     to 3 times. If every attempt conflicts, the shopper sees "Lots of people are checking out
     right now…".
   - **The first run after the fix** reported **19 passed, 0 flaky**, with no new "write
     conflict" `ErrorEvent`.
   - **If it comes back,** check the run's Workers Logs for `[serializable-retry]` lines, which
     show how many retries happened. Then count `ErrorEvent`s whose message contains "write
     conflict". A message saying "Lots of people are checking out" means all 3 attempts lost.
   - **It came back once, after `#1949`** (29 Dec 2026, Aheed, `#1958`): the first attempt timed
     out waiting for Stripe. The Workers Logs had **no** `[serializable-retry]` line, but an
     `Unhandled request error` for `POST /checkout`: a `DriverAdapterError` with
     `cause.originalCode` `40001`, thrown at `COMMIT`. The retry only checked `.code`, so a
     conflict raised at commit escaped it. **Since `#1958`** (staging `b67a185`, 30 Dec 2026),
     the check reads `cause.originalCode` too (`runtime-pitfalls.md`). If a flaky journey 2 has
     an `Unhandled request error` in its window, read that event's `error` field: it names the
     code.

**Checking the checkout retry still works** (post-ship sanity check, `#1949` and `#1958`):
1. **Quick:** the latest `deploy-staging` run's `e2e / suite` log ends `N passed` with no
   `flaky` or `Retry #` line:
   `gh run view --job <e2e job id> --log | grep -E "passed|flaky|Retry #"`.
   *Expected:* `19 passed`, and no `flaky`.
2. **Quick:** a read-only count of `ErrorEvent` rows whose `message` contains `write conflict`
   **or** `TransactionWriteConflict` (case-insensitive) since that run started, on the shared-cell
   staging database (`ep-damp-snow`). A conflict at `COMMIT` is recorded with the message
   `TransactionWriteConflict` only, so a `'%write conflict%'` filter alone never counts it
   (`#1958`).
   *Expected:* `0`.
3. **Quick (`#1958`):** query the persisted Workers Logs of `aheed-store-staging` and
   `afc-store-staging` over the `e2e / suite` job's window, filtering `$metadata.message` for
   `Unhandled request error`, then for `serializable-retry`. `scripts/query-worker-logs.ts
   --contains` can't do this, because it matches the request URL (`#1941`); filter on
   `$metadata.message` through the Workers observability query API.
   *Expected:* no `Unhandled request error` whose `error.cause.originalCode` is `40001`. A
   `[serializable-retry] placeOrder: attempt 1 of 3 conflicted` line is fine: it means a
   collision happened and was retried.
4. **Live, optional:** run `scripts/verify-serializable-retry.ts` against a non-deployed
   database, such as a throwaway branch of the ShopLocal staging Neon project
   (`bitter-rice-10528239`; its project-scoped key returns 404 on `/projects`, so address the
   project id directly) that you delete afterwards. Run it **from the main checkout** (its
   deployed-host refusal reads `secrets/*.vars` there), with a current Prisma client:
   `npx tsx <worktree>/scripts/verify-serializable-retry.ts --env-file <file>`.
   *Expected:* the statement-time code `P2034`; then
   `Commit-time case … name=DriverAdapterError code=undefined cause.originalCode=40001 thrown by the commit`;
   each case's `withSerializableRetry … committed: attempts = 2`; and `ALL CHECKS PASSED`, exit 0.
   `note: $disconnect() did not finish within 5 s` is expected (`#1964`).

Last run: 30 Dec 2026 after PR #1966 (`b67a185`, deploy run 52783186248). Steps 1 and 3 passed:
19 passed, 0 flaky; no `Unhandled request error` on either staging Worker from 15:50 to 15:54Z;
and one real retry, `[serializable-retry] placeOrder: attempt 1 of 3 conflicted; retrying in
103ms` on `aheed-store-staging` at 15:52:24Z. The two shops' checkouts collided, and the retry
caught it. Step 2 passed: 0 events since 15:50Z. All-time there are exactly two
`TransactionWriteConflict` events, both on `/checkout` before the fix (29 Dec 22:05:01Z, the
`#1958` run, and 30 Dec 11:17:20Z). Step 4 passed at Build and at Validate, on throwaway
branches.

**Counting green deploys in a row** (the Phase 0 gate, `#1931`):

```bash
gh run list --workflow deploy-staging.yml --branch staging --limit 10 \
  --json databaseId,headSha,conclusion,createdAt
```

The newest runs whose `conclusion` is `success` all have a green `e2e / suite` job, because the
workflow concludes `failure` if it fails. Count back to the first non-success.

### Owner steps (merqify-ai has no admin rights on environments or rulesets)

1. **Set the secret `E2E_ACCOUNT_PASSWORD`** in the GitHub `staging` environment, from
   `secrets/e2e-staging.vars`. Run this in your own terminal, from the main checkout (`E:\GitRepositories\shoplocal`),
   signed in as merqifyhub, so the value
   never appears in a chat. In Windows PowerShell, use `--body` and not a pipe, because 5.1 can
   add a line ending to piped input. The first command prints only the length:
   ```powershell
   $pw = [regex]::Match((Get-Content secrets\e2e-staging.vars -Raw), '(?m)^E2E_ACCOUNT_PASSWORD="(.*)"\r?$').Groups[1].Value
   $pw.Length
   gh secret set E2E_ACCOUNT_PASSWORD --env staging --repo MerQify/shoplocal --body $pw
   Remove-Variable pw
   ```
   Done on 29 Dec 2026.
2. **Set the variable `E2E_DB_HOSTS`** in the same environment, to the value of the same name in
   that file. It holds hostnames only, not secrets:
   `gh variable set E2E_DB_HOSTS --env staging --repo MerQify/shoplocal --body "<the two hosts>"`.
   Done on 29 Dec 2026.
3. **Add `staging-e2e / suite` to the `protect-main` ruleset's required checks,** but only after
   this suite has merged to `staging` and its first `e2e` job there is green. **Don't do this
   before the job exists on `staging`.** A required check that nothing reports blocks every
   promotion PR. **Done on 29 Dec 2026**, at the owner's request, using their merqifyhub login
   through the API, since merqify-ai has no ruleset rights. `protect-main` now requires
   `docs-gates`, `quality / kms`, `quality / quality` and `staging-e2e / suite`.

### Checking it still works (post-ship sanity check, `#440`)

Last run: 2026-12-29, on `staging` = `33030b36` (deploy run 52490136282), also posted on `#440`.
- Steps 1–3 passed: the suite reported 18 passed and 1 flaky.
- Step 4 was checked with a read-only database count instead of the staff page: 0 e2e orders on
  both staging databases.
- Step 5 waits for owner step 3. Owner step 3 was done on 29 Dec, so it applies to the next
  promotion PR.
- The one flaky test was `#1949`, a real checkout bug the suite found. It was fixed on staging in
  `b13b6ad`, and the run after the fix was 19 passed, 0 flaky (see "Reading a red run").

1. **The secret and variable exist.**
   `gh api repos/MerQify/shoplocal/environments/staging/secrets -q '.secrets[].name'` and the same
   with `/variables -q '.variables[].name'`.
   *Expected:* `E2E_ACCOUNT_PASSWORD` among the secrets, and `E2E_DB_HOSTS` among the variables.
2. **The newest staging deploy ran the suite.**
   `gh run list --workflow deploy-staging.yml --branch staging --limit 1`, then
   `gh run view <id> --json jobs -q '.jobs[] | "\(.name) \(.conclusion)"'`.
   *Expected:* a job `e2e / suite` with conclusion `success`.
3. **Its report was uploaded.**
   `gh api repos/MerQify/shoplocal/actions/runs/<id>/artifacts -q '.artifacts[].name'`, or the
   run's Artifacts list.
   *Expected:* `playwright-report`.
4. **It left no e2e orders behind.** As a staff user on `aheed-staging.merqify.com` and
   `staging.aheedfoodcentre.co.uk`, open `/staff/orders?status=all&q=e2e-` (the search matches
   order emails).
   *Expected:* no order. **Fail** if an `e2e-…@example.com` order is listed after the run finished.
5. **The promotion PR is gated** (after owner step 3). Open the next "Promote … to production" PR.
   *Expected:* `staging-e2e / suite` is listed as a required check. While it runs or fails, the
   merge is blocked.

## Rollback and restore (#438)

What to do when a deploy goes bad. Both procedures were rehearsed and timed on staging on
29 Dec 2026, and the numbers below are what happened, not estimates. Spec:
`specs/2026-12-29-rollback-restore-rehearsal/`.

### Which one: roll back, restore, or fix forward

| What went wrong | Do this | Why |
|---|---|---|
| A bad deploy whose schema change was add-only, or had no schema change | **Roll back the application** (`worker-rollback.ts --rollback`) | The previous code runs fine on the newer schema. The add-only migration check (#1932) is what keeps that true, and it was seen to hold on 29 Dec: a release from before the 25 Dec migration served healthily on today's schema. |
| A bad migration that only added (a column, table or index) | **Fix forward**: a new PR, through staging | Rolling back the code leaves the added columns unused and harmless. Removing them is itself a destructive migration, which #1932 makes an owner decision. |
| Data lost or corrupted (a bad script, a wrong `UPDATE`, rows deleted) | **Restore from a point-in-time Neon branch.** Owner only. | A rollback restores code, not data. Branch the database as of just before the damage, compare, and copy back what's needed. Restore a whole branch in place only if the owner decides to. |
| A wrong config value or secret (a key rotated, a URL mistyped) | **Fix the secret** (`wrangler secret put` or the dashboard). Don't roll back. | A rollback wouldn't fix it: the 29 Dec rollbacks kept the same secret names (see below). |

Rolling back changes only the app Worker. The scheduler and inbound-email Workers of each cell
deploy separately, and roll back the same way in the Cloudflare dashboard (Workers → the Worker →
Deployments). They weren't rehearsed.

### Application rollback

`scripts/worker-rollback.ts` runs over `curl`, because `wrangler` can't reach Cloudflare's API from
the owner's machine. Run it from the main checkout, which holds `secrets/`:

1. **See what you'd roll back to:**
   `npx tsx scripts/worker-rollback.ts --worker <worker> --status`.
   It prints the current and previous deployments, each version's commit, and its secret names.
   **Note the current version id: it's your way back.**
2. **Roll back:** `npx tsx scripts/worker-rollback.ts --worker <worker> --rollback`.
   It deploys the version the previous deployment served at 100%. It then waits until
   `/api/health` reports that version's commit with `db.ok: true`, and prints the times.
3. **Return, or move to any recent version:**
   `npx tsx scripts/worker-rollback.ts --worker <worker> --forward <version-id>`.

**Which Workers:** `aheed-store-staging`, `afc-store-staging`, `aheed-store-production` and
`afc-store-production`, each tied to its own `secrets/*.vars` file. The script refuses any other.

**After a rollback, the next merge to that branch deploys forward again as normal.** A rollback is
a stop-gap until the fix is merged, not a state to leave in place.

**Production is the owner's, from their own terminal.** These commands are for when the owner
decides to roll back:

```
! npx tsx scripts/worker-rollback.ts --worker aheed-store-production --status
! npx tsx scripts/worker-rollback.ts --worker aheed-store-production --rollback
! npx tsx scripts/worker-rollback.ts --worker afc-store-production --status
! npx tsx scripts/worker-rollback.ts --worker afc-store-production --rollback
```

The Cloudflare dashboard does the same: Workers → the Worker → Deployments → Rollback. It doesn't
confirm health afterwards, so check `/api/health` yourself.

#### Measured on staging, 29 Dec 2026

The times are from script start. A real incident also includes the time it takes to decide.

| Worker | From → to | Starting version | Script start → deploy | Deploy → health confirmed | Total |
|---|---|---|---|---|---|
| `aheed-store-staging` | `33030b3` → `694ee1f` (rollback) | `08f3b360` (#782) | 15.5 s | 13.6 s | **29.1 s** |
| `aheed-store-staging` | `694ee1f` → `33030b3` (forward) | | 3.0 s | 12.8 s | 15.8 s |
| `afc-store-staging` | `33030b3` → `694ee1f` (rollback) | `794ca991` (#587) | 4.1 s | 13.0 s | **17.1 s** |
| `afc-store-staging` | `694ee1f` → `33030b3` (forward) | | 4.7 s | 11.4 s | 16.0 s |
| `aheed-store-staging` | `33030b3` → `2defae5`, from before the 25 Dec migration | | 2.8 s | 12.3 s | 15.0 s |
| `aheed-store-staging` | `2defae5` → `33030b3` (return) | | 3.0 s | 13.0 s | 16.0 s |

Every rollback was well inside the 15-minute target. Afterwards, both Workers served their
starting version at 100% (`--status`).

**What was observed:**

- **Health while rolled back:** `aheed-staging` and `srimart-staging` both served `694ee1f` with
  `db.ok: true` and the reference database reachable. `staging.aheedfoodcentre.co.uk` did the same.
- **Old code on a newer schema:** no migration separates `694ee1f` from `33030b3`, so the extra
  step to `2defae5` was added to test this. `2defae5` is the last staging release before
  `20261225120000_multi_theme_storefronts`, an add-only migration. It served on today's schema with
  `db.ok: true`, the reference database reachable, and `HTTP 200` on both shops' home pages.
- **Secrets:** each rolled-back version carried exactly the same secret names as the version it
  replaced: 25 on `aheed-store-staging` and 26 on `afc-store-staging`.
  **Not tested:** whether a secret whose value was changed between two versions comes back at its
  old value (`#1950`). After rolling back across a rotation, check whatever uses that secret.
- **Each release made exactly one deployment.** The deploy workflow's `wrangler secret put` steps
  didn't add deployments of their own, so "previous deployment" really was the previous release.

### Neon point-in-time restore

`scripts/neon-restore-rehearsal.ts --target shoplocal|afc` proves on staging that a branch taken
as of a past moment holds the past. It works only on the two staging projects, which are written
into the script, and uses the project-scoped keys in `secrets/neon-staging.vars`. It:

1. finds the newest `Session` row
2. branches the database as of 60 seconds before that row
3. checks the row is absent on the branch, that nothing newer is there, and that older rows are
4. deletes the branch

It never restores, resets, or writes to the live database.

#### Measured on staging, 29 Dec 2026

| Target | History retention | Branch point T | Read project | Read parent | Create branch | Branch ready | Prove | Delete | Total |
|---|---|---|---|---|---|---|---|---|---|
| `shoplocal` (`bitter-rice-10528239`) | 21 600 s (6 h) | 2026-12-29 09:30:02 UTC | 1.0 s | 0.6 s | 0.6 s | 3.8 s | 0.8 s | 0.7 s | **7.4 s** |
| `afc` (`damp-butterfly-04422747`) | 21 600 s (6 h) | 2026-12-29 09:29:52 UTC | 3.3 s | 1.7 s | 0.6 s | 9.1 s | 1.2 s | 3.1 s | **18.9 s** |

On each branch, the newest parent row was absent and no `Session` row was newer than T. There were
84 (ShopLocal) and 50 (AFC) older rows. Each branch was deleted afterwards.

One earlier ShopLocal run stopped safely. Its branch POST hit `curl: (35)`, so nothing was
created, and the script looked the branch up by name, found nothing, and exited. POSTs now retry
only on curl exits that mean the request never left (`6`, `7`, `35`).

**History window:** both staging projects keep **6 hours**. A point-in-time branch can only reach
back that far. **Production keeps 7 days**: on 29 Dec 2026 the owner raised both production
projects, ShopLocal (`ep-dry-mouse`) and AFC (`ep-weathered-leaf`), for #1931. `uk-location-reference`
is rebuilt from source rather than restored, so it doesn't need a longer window.

**In production (owner only, Neon console):**
1. Open the project, then Branches → the production branch → Create branch, with "Data as of" set
   to a time just before the damage.
2. Connect to that branch read-only and compare it with production. Copy back only what's needed.
3. Use **Restore** on the production branch itself only as a deliberate owner decision. Before
   confirming, read what the console says it keeps of the current state.
4. Delete the comparison branch afterwards.

### A failed migration

Both deploy workflows run **build, then `prisma migrate deploy`, then the route check, then
`wrangler deploy`**. Each cell has its own job.

- **What it looks like:** the "migrate" step goes red, and every step after it is skipped.
  **The Worker isn't deployed, so the previous version keeps serving traffic.** `/api/health` still
  shows the old commit.
- **The schema:** assume a failed migration **may be partly applied**. Nothing here has confirmed
  that Prisma runs each one in a transaction. It leaves a row in `_prisma_migrations` with no
  `finished_at`, and later deploys refuse to run until it's resolved (`P3009`). Before resolving,
  compare the migration's SQL with the database's actual state.
- **Read the state, read-only:** check `DIRECT_URL` and `DATABASE_URL` in the process environment
  one at a time first (`CLAUDE.md`). Then run `npx prisma migrate status` with the target
  environment's `DIRECT_URL`, and read its datasource host before trusting the answer.
- **Resolving it is an owner step:** fix the migration in a new PR, then
  `prisma migrate resolve --rolled-back <name>` against that database, then redeploy. On
  production, the owner runs this as a `! …` command.

**Last run: 29 Dec 2026**: both staging Workers rolled back and forward, and both staging Neon
projects branched and checked. The details are in the tables above.

### Sanity check: are the tools still ready? (`#438`)

Run this after any change to either script or to the keys, and before relying on them in an
incident. Run it from the main checkout, which holds `secrets/`. Steps 1–3 only read. Step 4
creates and deletes a staging branch. Step 5 changes what staging serves, for about a minute.

1. **The help text works without credentials:**
   `npx tsx scripts/worker-rollback.ts --help` and
   `npx tsx scripts/neon-restore-rehearsal.ts --help`.
   *Expected:* both exit 0 and list the four Workers and the two staging targets.
2. **Anything not on the list is refused:**
   `npx tsx scripts/worker-rollback.ts --worker some-other --status` and
   `npx tsx scripts/neon-restore-rehearsal.ts --target production`.
   *Expected:* both exit 2 and say "unknown". No request is sent.
3. **The Cloudflare token can still read deployments:**
   `npx tsx scripts/worker-rollback.ts --worker aheed-store-staging --status`, then the same with
   `afc-store-staging`.
   *Expected:* exit 0, a `Current` and a `Previous` deployment, each with a commit and its secret
   names. The current commit matches `/api/health`. **Fail** on `Cloudflare GET failed (HTTP 403)`:
   the token lost Workers Scripts access.
4. **The Neon keys can still branch:**
   `npx tsx scripts/neon-restore-rehearsal.ts --target shoplocal`, then `--target afc`.
   *Expected:* `PROOF PASSED` and `Deleted branch rehearsal-438-…`, exit 0, in well under a minute.
   **If it says "sign in on the staging host and re-run",** sign in on that host and run it again:
   nothing has signed in for nearly 6 hours. **Fail** on HTTP 401 or 403 from Neon: the key was
   revoked or its scope changed (`env-setup.md`, "Neon API keys").
5. **Rolling back works end to end.** Optional, and only when no staging PR is merging:
   `--rollback`, then `--forward <the starting version id it printed>`, on one staging Worker.
   *Expected:* each exits 0 with "Health confirmed", in under a minute. `--status` afterwards shows
   the starting version at 100%.

**Last run: 29 Dec 2026.** Steps 1–4 passed after PR #1951 merged. Step 5 is the rehearsal
recorded in the tables above.

## Anonymous edge page cache (#1969)

Every app Worker's `main` is `worker.ts`, which passes each request through
`lib/edge-page-cache.ts` before OpenNext. A cookie-less `GET` of a public storefront page is
answered from Cloudflare's Cache API for 10 minutes, so it runs no Next, no Prisma and no Neon. The
rule and its reasons are in `specs/architecture.md` §3.4 ("Caching"), and the traps are in
`runtime-pitfalls.md` ("Cloudflare edge caching of Worker routes"). What an operator needs:

- **Reading it.** An eligible request's response has `x-edge-page-cache: HIT` or `MISS`. An
  ineligible one has no such header: any cookie, `/staff`, `/account`, `/cart`, `/checkout`, `/api`,
  or `HEAD`. A `HIT` still sends browsers `private, no-cache, no-store`, so `cf-cache-status` never
  shows it, and the dashboard's cache analytics don't count it.
- **"A shopper still sees the old price."** If they aren't signed in, that's expected for up to 10
  minutes after a staff edit. Signed-in staff always see the live page. To clear it sooner,
  **Purge Everything** (or purge by hostname) on the zone. Purge-by-URL can't reach these entries,
  because their key carries an extra `__epc` parameter. Purge on edit is `#1970`.
- **After a deploy** nothing needs purging. The key includes the Worker version id, so the new
  version starts cold and never serves the old build's HTML.
- **Switching it off** in an emergency: revert `wrangler.toml`'s `main` to
  `.open-next/worker.js` and deploy. Or roll the Worker back (above) to a version from before
  `bb76d4d`.
- **Each data centre has its own copy** (no tiered cache), so the first visitor in each location
  gets a `MISS`.

### Checking it still works (post-ship sanity check, `#1969`)

Use `curl -sS -i <url> | grep -iE '^(HTTP|x-edge-page-cache)'`. Send a `GET`, never `curl -I`.
In Git Bash, don't add `-o /dev/null` or `-o NUL` (`CLAUDE.md`, "Windows shell"). These steps only
read.

1. **Quick:** `https://staging.aheedfoodcentre.co.uk/categories`, twice.
   *Expected:* `200` with `MISS` (or `HIT` if it's already warm), then `200` with `HIT`. This host
   is a zone **route**, like the live `www.aheedfoodcentre.co.uk`. `MISS` twice means the cache
   isn't working there.
2. **Quick:** the same on `https://aheed-staging.merqify.com/categories` and
   `https://srimart-staging.merqify.com/categories`.
   *Expected:* the second request shows `HIT`.
3. **Quick:** step 1 again with `-H 'Cookie: probe=1'`, and then `/staff`.
   *Expected:* no `x-edge-page-cache` header on either. `/staff` answers `307` to `/login`.
4. **Quick:** a `HIT` response's body ends in `</html>` and contains no `data-dgst`. Check with
   `curl -sS <url> | tail -c 20` and `curl -sS <url> | grep -c data-dgst`.
   *Expected:* `</html>`, and `0`.
5. **Live** (needs a staff sign-in): change one product's price, then open that product in a
   private window.
   *Expected:* staff see the new price at once. The private window shows it within 10 minutes.
   Put the price back afterwards.

On production, use `www.aheedfoodcentre.co.uk`, `aheed.merqify.com` and `srimart.merqify.com`.

**Last run: 2 Jan 2027** on staging, after PR #1972 (`bb76d4d`, deploy run 53269659922). Steps
1–4 passed: `MISS` then `HIT` on all three hosts, and on an AFC product page. The cached bodies
were complete, and on AFC they were the same size as the live render. Step 5 has not been run.
**Production, 2 Jan 2027,** after promotion PR #1978 (`93210b1`, run 53278803801): steps 1–4
passed on all three production hosts, and `robots.txt` lists `Disallow: /search` (release issue
#1976).

## Daily Neon usage report (#1975)

Neon bills each project for compute while it is awake, and the owner wants to see, day by day,
whether bot traffic still drives that. The production Neon keys are owner-only (`env-setup.md`,
"Neon API keys"), so the report is collected on the owner's machine and only the figures are sent
to the platform:

1. **A Windows scheduled task** ("MerQify Neon usage") runs `scripts/neon-usage-task.ps1` once a day.
   The wrapper updates an ops checkout to `origin/main` and runs `scripts/neon-usage-report.ts
   --include-production --push production`.
2. **The collector** reads each project with `GET /projects/<id>` and `/endpoints` only. It keeps a
   CSV backup in `%LOCALAPPDATA%\MerQify\neon-usage\` and POSTs the figures (never a key) to
   `https://aheed.merqify.com/api/platform/neon-usage`, with `NEON_USAGE_INGEST_TOKEN`.
3. **Platform admin → Costs** (`/staff/platform/costs`) shows them under "Neon usage (daily)".

### One-off setup (owner)

Run these in your own PowerShell, not as `!` commands in a Claude session: they read and write the
production key file.

1. **An ops checkout on `origin/main`.** It needs no `npm ci`: the collector uses only Node's
   built-ins, and `npx -y tsx@4` fetches tsx.
   `git -C E:\GitRepositories\shoplocal worktree add --detach E:\GitRepositories\shoplocal-ops origin/main`
2. **Project ids next to the keys.** In `secrets\neon-production.vars`, beside each
   `NEON_API_KEY_<NAME>`, add `NEON_PROJECT_ID_<NAME>="<project id>"`. It's the id in the Neon
   console's project URL. Ids are not secret. A key with no id is skipped, and the run says which
   variable is missing. The two staging ids are built in.
3. **The ingest token**, one random value used in two places:
   - generate it: `[Convert]::ToBase64String((1..32 | % { Get-Random -Max 256 }))`;
   - put it on the production Worker:
     `npx wrangler secret put NEON_USAGE_INGEST_TOKEN --env production` (paste the value), or use
     the dashboard → `aheed-store-production` → Settings → Variables and Secrets;
   - add it to `secrets\neon-production.vars` as `NEON_USAGE_INGEST_TOKEN_PRODUCTION="<value>"`.

   It can only add usage rows, so it gives no reach into Neon or the shops' data. It is a Worker
   secret only, with no GitHub secret (`env-setup.md`).
4. **A first run by hand:**
   `powershell -NoProfile -ExecutionPolicy Bypass -File E:\GitRepositories\shoplocal-ops\scripts\neon-usage-task.ps1`,
   then read `%LOCALAPPDATA%\MerQify\neon-usage\task.log`.
   *Expected:* one line per project, then `pushed to aheed.merqify.com: written <n>, skipped 0`, and
   `exit 0`.
5. **The daily task:**
   `schtasks /Create /TN "MerQify Neon usage" /SC DAILY /ST 08:30 /F /TR "powershell -NoProfile -ExecutionPolicy Bypass -File E:\GitRepositories\shoplocal-ops\scripts\neon-usage-task.ps1"`.
   It runs while you're signed in to Windows. A missed day only leaves a gap: the next run's figures
   still cover it.

**To add a project** (the image hub, the UK location reference database, a dev project): create a
key in that project's Settings → API keys, then add `NEON_API_KEY_<NAME>` and
`NEON_PROJECT_ID_<NAME>` to `secrets\neon-production.vars`. It appears after the next run.

### Reading the report

Each project shows the **last day**, the **7-day average**, **month to date** and **projected month**.
Each figure is in dollars, CU-hours and hours awake. The figures are compute only, at the Launch
rate ($0.106 per CU-hour); storage and data transfer are not included. "Not enough data" means the
project has only been recorded once so far. A warning appears if the newest snapshot is over 36
hours old, which means the task has stopped: read `task.log`.

| Flag | Means | Do |
|---|---|---|
| `AWAKE` | Awake more than 6 hours in the last day. | Find what wakes it: bots on a page the edge cache doesn't cover (`#1969`), a scheduled job, or a monitor calling a route that reads the database. Block AI training crawlers in Cloudflare if it's bots. |
| `MAX_CU` | An endpoint can autoscale above 2 CU. | Set its max autoscaling to 1–2 CU in the Neon console, in that branch's compute settings. |
| `RISING` | The last day cost over 50% (and over $0.05) more than the 7-day average. | Look at that day's traffic and deploys before it becomes the new normal. |

### Checking it still works (post-ship sanity check, `#1975`)

1. **Quick:** `npx tsx scripts/neon-usage-report.ts --help`.
   *Expected:* exit 0, naming both push hosts.
2. **Quick, staging:** `npx tsx scripts/neon-usage-report.ts --push staging --secrets-dir <main clone>\secrets --out <temp dir>`.
   *Expected:* the two staging projects, then `pushed to aheed-staging.merqify.com: written 2,
   skipped 0`.
3. **Live:** Platform admin → Costs on that host shows "Neon usage (daily)" with those projects, and
   the newest snapshot from a minute ago.

**Last run:** not yet (this slice is in Build).

## Keeping this runbook current

This document should evolve the same way the process it describes does — mechanically-checked
where possible, judgment-checked where not.

**During Document (build notes):** if Build surfaced anything reusable — an unexpected failure mode,
a diagnostic command that worked, a workaround, a new decision point — flag it as a runbook
candidate in that slice's own build notes (its `Known-shaky areas` or `Decisions taken` section is
the natural place), even though it doesn't get folded into this shared file until Document (final).

**During Document (final):** review that slice's build notes and its actual validation history for
anything that generalizes beyond the one slice, and fold it in here:
- New failure modes → add a row to the consolidated troubleshooting table (or a stage's own table if
  it's specific to one stage).
- New decision points → add a row to the decision-point summary.
- New commands/diagnostics that proved useful → fold into the relevant stage's manual procedure.
- **Consolidate, don't accumulate.** This file describes *how to operate the system*; a slice's own
  `build-notes.md` retains the detailed chronological history of what happened during that specific
  run. If a lesson here turns out to be a one-off that never recurred, it's still worth keeping as
  the "why" behind a rule — but a growing list of near-duplicate rows should be merged rather than
  left to accumulate.
- **Bump this doc's front-matter `version` and `updated` date whenever content changes**, and re-run
  `npm run kms:build-index` **last**, after all edits, per the ordering rule this same document
  states above — this file is itself a KMS-indexed artifact and is not exempt from its own advice.

**Anyone hitting a previously undocumented problem** should add it here once resolved, using the
Symptom → Likely cause → Checks → Resolution shape already established above, so the next person (or
the next automated loop) diagnoses it faster than the first time it happened.

---

## Branch strategy and CI — the detail

Moved here from `CLAUDE.md` in #786, which now carries only the rules that apply to virtually every
change (feature branch into `staging`, `staging` into `main` by PR, never push directly, red checks
cannot merge, every PR cites its issue and touches the CHANGELOG) plus a pointer to this section.

**Note on one rule that was dropped rather than moved.** `CLAUDE.md` used to require every PR to
carry `phase:P_` and `gate:_` labels. Only two such labels have ever existed in this repository
(`gate:4`, `phase:P9.2`), so the rule was unenforceable as written; it was removed in #786 rather
than satisfied by creating a full label taxonomy nothing would check. The delivery board's **Phase**
field and the GitHub milestone already carry phase information (`#546`).

- `feature/<slug>` → PR into **`staging`** (auto-deploys to `staging.aheedfoodcentre.nocaped.com`).
- **`staging` → `main`** via PR, deploying to `aheedfoodcentre.nocaped.com`. Never push directly to
  `main`/`staging`.
- **The repository lives at `MerQify/shoplocal`** (the MerQify GitHub organisation), transferred on
  2026-11-27 (#1771). The old names `sriahead/merqify` and `sriahead/aheed-online-store` redirect
  to it, as `sriahead/merqify-image-hub` does to `MerQify/image-hub`. **Never create a repository
  under any of those old names** — that silently ends the redirect, and every old link, clone and
  remote breaks. Older specs and change-log rows keep the old names on purpose. The delivery board
  is **MerQify project #3** ("ShopLocal — Delivery"): board commands use `3 --owner MerQify`. `sriahead`
  project #2 is now the client's own board ("Aheed Food Centre — Delivery"); ShopLocal issues never
  go there (#1852; checked 2026-12-18: #1857 and #1868 are on MerQify #3 only).
- **THIS REPOSITORY IS PUBLIC** — `gh api repos/MerQify/shoplocal --jq .visibility`
  returns `"public"`, confirmed 2026-09-07 (#644). That matters because this section spent weeks
  asserting a **private-repo, free-plan** limitation as a current constraint on what protection is
  available here, and it is not one: the paid-plan restriction on required reviewers applies to
  *private* repositories. **Nobody rechecked the premise after the repo's visibility changed** —
  the same shape as the GAP-011 ruling that sat deferred behind a question already answered one
  document over. Before citing a plan limitation as a reason something cannot be enforced, re-read
  `.visibility`.
- **Partially closed gap — a PR can no longer be merged with red checks, but the branch strategy is
  still not fully enforced.** Two separate controls; the second is now in place:
  1. **Production deploys have an approval gate (6 Dec 2026).** At #644 it was deliberately not
     adopted: as sole maintainer the user would only approve their own deploys. With Aheed Food
     Centre live and launching on 10 Dec 2026, the owner approved it as a deliberate stop against
     an accidental release: any merge to `main` deploys both cells. `deploy-production.yml` has a
     `release-approval` job on the `production-release` environment (required reviewers sriahead
     and merqifyhub, self-review allowed, deploys from `main` only). `deploy` and `deploy-afc`
     need it; rejecting it skips both. `environment: production` still only selects the secret
     set, so the nightly jobs that share it are not gated. To remove the gate, drop the job and
     its `needs`, then delete the environment.
  2. **Required status checks ARE now configured on both branches** (#644, 2026-09-07), closing the
     half of #472 that mattered most. Each ruleset carries a `required_status_checks` rule naming
     exactly three contexts — **`docs-gates`, `quality / kms`, `quality / quality`** — with
     `strict_required_status_checks_policy: false` (a PR need not be rebased first; the goal is
     "red cannot merge", not "must be up to date"). **The context strings were read from the check
     names a real completed run actually reported** (PRs #640 and #643), never guessed: a
     `required_status_checks` rule naming a context nothing reports blocks every merge on that
     branch permanently, which is precisely why #539 deferred adding one. If you add a workflow
     job and want it required, read its reported name from a finished run first. **`deploy` is
     deliberately NOT required** — it runs on `push`, not `pull_request`, so requiring it would
     block every PR forever.
     Note **both branches ARE covered by repository
     rulesets**, and this line said "No branch protection at all, on either branch" until
     2026-09-02 (#537). **The check it cited cannot see rulesets.**
     `gh api repos/MerQify/shoplocal/branches/main/protection` queries *classic* branch
     protection and returns **`404 Branch not protected`** whether or not a ruleset is active, so
     P9.2's verification was structurally incapable of finding the thing it concluded was absent.
     **Use `gh api repos/MerQify/shoplocal/rulesets` instead** (add `/<id>` for the
     rules), and **`gh api repos/MerQify/shoplocal/rules/branches/<branch>` to ask what
     actually applies to a branch** — that second endpoint is the one that catches a ruleset
     created successfully with a ref condition matching nothing, which a reading of the
     declaration alone cannot.
     Actual state, confirmed 2026-09-07: two **active** rulesets, each carrying `pull_request`
     (so a **direct push to either branch is blocked**), `non_fast_forward`, `deletion` and — since
     #644 — `required_status_checks`, each with **`required_approving_review_count: 0`** and **no
     bypass actors**. `protect-main`'s condition is `~DEFAULT_BRANCH` (`main` only);
     **`protect-staging`** (added by #539) is scoped to `refs/heads/staging`.
  So the substance of the warning is narrower again: **a PR into either branch can still be opened
  and merged by its own author** — with `required_approving_review_count: 0`, self-merge remains
  possible — but **no longer with red checks**, and no longer without a PR at all. Note the
  paid-plan 422 recorded above is about **required reviewers specifically**, not about rulesets —
  reading it as "branch protection is unavailable here" is what kept `staging` uncovered for so
  long, and later kept required status checks unattempted for longer still.
  The historical warning still stands as written for a different reason: **PRs #464, #465 and #466
  all merged straight into `main` on 2026-08-30**, bypassing `staging` entirely, and
  `deploy-production` ran on each; **neither ruleset would have stopped any of them**, since each
  was a genuine PR and nothing constrains a PR's *source* branch. Treat PR review discipline as the
  only real gate for that, and check the base branch of every PR you open.
- **Quality checks live in `.github/workflows/quality.yml`** (`on: workflow_call`), added by P9.2
  (#435). **All three of `gates.yml`, `deploy-staging.yml` and `deploy-production.yml` call it**, so
  neither deploy path runs a weaker set than a PR runs. (`deploy-staging.yml` was the last to get it,
  in #539; it previously ran **no** checks, justified by a comment asserting that `gates` had already
  run on the PR that produced the merge — true only once a ruleset made a PR mandatory, which is why
  #539 added `protect-staging` in the same slice rather than the workflow job alone.)
  **Add a new check there, not to a caller** — duplicating the steps into each is
  what let the production path drift to running none at all. **Only the Gate 4 CHANGELOG diff stays
  inline in `gates.yml`'s `docs-gates` job**, because it genuinely needs `github.base_ref`, which a
  `push` event does not have.
- **Both KMS checks (`kms:validate` and `kms:check-generated`) live in `quality.yml`'s own `kms`
  job**, moved there 2026-09-02 (#537, resolving #473). Until then this file, `gates.yml` and
  `quality.yml` all claimed the `ARTIFACT_INDEX` staleness check *also* needed `github.base_ref`;
  it never did — it copied a file, regenerated, and diffed. That untrue sentence, repeated in three
  places, is the whole reason the production deploy path ran **no** KMS checks at all. The `kms` job
  is separate from `quality` because `continue-on-error` is per-job: it is **blocking on the
  pull-request path and non-blocking on both deploy paths** (`kms_blocking: false` from
  `deploy-production.yml` and, since #539, from `deploy-staging.yml`). The PR is the gate; on a
  branch the same check is a drift tripwire, and failing a deploy cannot un-merge drift that already
  landed — it only withholds the fix. **Whether the non-blocking branch actually resolves as
  intended was never verified, and #541 is now CLOSED as an accepted risk rather than left open
  indefinitely (#644, 2026-09-07).** `continue-on-error` is inert on a *passing* job, so the first
  post-promotion `deploy-production` run (`33606818256`, 2026-09-02) proved nothing despite being
  the run everyone was waiting for — and neither did `34103597181` on 2026-09-07, for exactly the
  same reason. That is not bad luck: **the only way to observe the false branch is to deliberately
  push a broken KMS artefact to `main`**, i.e. to ship a known-bad artefact through the production
  deploy path to watch what happens. That price is not worth the information, because **the failure
  direction is safe**: if the expression does not resolve as intended the job stays *blocking*, so
  a stale artefact would stop a production deploy rather than pass silently — loud and wrong, not
  quiet and wrong. Recorded here rather than carried as a permanently-open issue nobody can close.
  If a KMS check ever does fail on a deploy branch, that run is the free observation; note what it
  did.
- **`npm run kms:build-index` writes TWO files** — `ARTIFACT_INDEX.md` and
  `app/(admin)/staff/runbook/docs.ts` — and they go stale under **different** conditions, which is
  what made a one-file check look adequate for so long. The index renders **front-matter only**;
  `docs.ts` embeds each document's **full body**. So editing a doc's content without touching its
  front-matter rebuilds the index byte-identically and `docs.ts` differently. Commit `122609c` did
  exactly that (five roadmap change-log rows, front-matter untouched) and shipped a stale
  `/staff/runbook` article to production with every check green. **Never enumerate the generated
  files by hand** — `kms/scripts/build-index.ts` exports `GENERATED_ARTIFACTS`, and both
  `kms/scripts/check-generated.ts` and `scripts/sdd-check.ts` derive their coverage from it, so a
  third output is covered the moment it is added. `npm run kms:check-generated` is the one command
  that answers "are the generated artefacts current?".
- **Both deploy workflows build BEFORE they migrate** (P9.2, #434). `prisma migrate deploy` used to
  run first, so a build failure left the database migrated while the Worker still served the previous
  bundle — and the adapter build is the step most likely to fail (a root `proxy.ts` once passed
  `next build`, `lint`, `typecheck` and every test, failing only there). Do not reorder these back.
  The window is narrowed, not closed: a `wrangler deploy` failure *after* a successful migrate still
  leaves production migrated ahead of its code, which is #438's territory.
- Both `staging` and `production` need their own GitHub environment secrets: `CLOUDFLARE_API_TOKEN`,
  `CLOUDFLARE_ACCOUNT_ID`, `DIRECT_URL` (used for `prisma migrate deploy` in CI). Separately, each
  Cloudflare Worker needs its own **runtime** secret set via `wrangler secret put NAME --env <env>`
  (`DATABASE_URL` at minimum) — the GitHub Actions secrets above do not populate these; they're two
  different secret stores.
- **A `prisma migrate deploy` step failing with `P1001: Can't reach database server` in
  `deploy-staging`/`deploy-production` is not necessarily a real outage** — before assuming Neon is
  down and either blind-retrying or escalating, run `DIRECT_URL=<the same URL> npx prisma migrate
  status` from a local machine against the identical `DIRECT_URL`. Hit at PR #485's `deploy-staging`
  run (2026-08-31, run `33366365439`): the migrate step failed with `P1001` against staging's direct
  endpoint, but a local `prisma migrate status` against that exact URL succeeded seconds later and
  correctly reported the pending migration — proving the database was up and reachable, and the
  failure was a transient GitHub Actions-runner-to-Neon network blip. `gh run rerun <id> --failed`
  then succeeded on the first retry. The local check is what distinguishes this from a real outage
  (where retrying would be pointless) or a genuine connection-string/firewall problem (where
  retrying would just fail again) — don't skip straight to either conclusion.
- **A workflow carrying `schedule` or `workflow_dispatch` does nothing until it reaches the default
  branch (`main`), however correct it looks on `staging`.** GitHub resolves both triggers against
  the default branch specifically — not whatever branch the file was merged to. Found 2026-09-16
  (`#772`): `.github/workflows/sync-reference-data.yml` shipped with `#764` onto `staging` and has
  never existed on `main`, so its `cron: "0 4 3 * *"` was inert and `gh workflow run
  sync-reference-data.yml --ref staging` failed outright with `HTTP 404: workflow … not found on
  the default branch` — a dispatch is impossible too, not just the schedule. **Invisible in the
  usual places**: the file is present and correct on the branch everyone works on,
  `gh workflow list --ref staging` shows it, and `lint`/`typecheck`/`test`/`build` say nothing about
  workflow placement — the only tell is the absence of runs, and a job that has never run produces
  no failure to notice. This repo merges into `staging` and promotes to `main` separately, so
  **every** scheduled workflow it adds has a dormant period lasting until that promotion —
  `fill-product-images.yml` has the identical shape. Check `git ls-tree origin/main --name-only
  .github/workflows/` before trusting that a new `schedule`/`workflow_dispatch` workflow will
  actually fire.

