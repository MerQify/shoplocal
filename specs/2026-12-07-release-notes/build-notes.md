# Structured release notes and human validation before release (build notes)

Tracking issue #1806. Standard MerQify/standards#3. Draft PR #1812 (base `staging`).

## State at 2026-12-07 (before the owner's context clear)

- **Stage: Spec approved, Build not started.** The owner approved the spec on 2026-12-07 with the
  recommended options (`releases/` in this repo; the owner runs staging checks by default; the CI
  check blocks from day one) and asked for the build to start as soon as possible.
- **Worktree:** `E:\GitRepositories\aheed-wt-1806`, branch `feature/1806-release-notes`, cut from
  `origin/staging` at `3abd9a4b`. `npm ci` and `db:generate` done (own `node_modules`, no junction).
- **Commits on the branch:** spec, changelog line, approval. Nothing else.
- **The pilot:** release notes for `0038093` are the body of #1807 (with evidence comments). The
  local source file was a scratchpad file; take the current #1807 body
  (`gh issue view 1807 -R MerQify/shoplocal --json body`) as the starting point for
  `releases/2026-12-07-0038093.md`.

## Build order (next session)

1. Templates: `specs/templates/release-notes.md` (eleven sections + traceability, modelled on
   #1807) and a Staging checks section in `specs/templates/feature-spec/validation.md` (R3, R5).
2. `scripts/release-notes-lib.ts` (pure: range, commit parsing, slice lookup, risky paths,
   `--check` rules, issue body) and `scripts/release-notes.ts` (CLI, health reads injected);
   `npm run release:notes`; `tests/release-notes.test.ts` with a fixture git repo (R6-R8, R11).
   Reuse the style of `scripts/sdd-promotions.ts` (pure module, CLI separate).
3. `releases/2026-12-07-0038093.md` from #1807, with front-matter (`promotion: 1810`,
   `release-issue: 1807`); `kms:coverage -- --update` scoped to `releases/` only.
4. `scripts/sdd-check.ts`: Staging checks rule for slice folders dated on/after the merge date
   (R4); `scripts/sdd-promotions.ts`: release file per promotion after that date (R10); tests.
5. `gates.yml`: step beside Gate 4, `if: github.base_ref == 'main'` (R9) and its test.
6. Docs: `CLAUDE.md` gate 5, `specs/sdd-workflow.md` `## Release`, operator runbook, `/ship`,
   `/build-notes`, `/validate`, PR template (R1, R2, R12). Then `kms:build-index`,
   `kms:assemble:internal`, `kms/site-internal` Next build.
7. Full suite with `--maxWorkers=4`; CHANGELOG entry expanded.

## Constraints to remember

- **Aheed launches 10 Dec 2026.** Don't let the R9 CI step block that promotion; if it is merged
  before then, the launch release follows the notes by hand.
- Staging merges are free; ask before any `staging` → `main` promotion; the owner merges
  promotions and approves production runs (the assistant's merge to `main` is blocked).
- MerQify commits: `git -c user.name="Srikanth Gedela" -c user.email=sriahead@gmail.com`.
- Leave the main checkout (`aheed-online-store`, 88 uncommitted files) alone.
- R13 (copy to MerQify/standards) happens only after this merges to `staging`; the standards
  local clone is on `feature/decision-register` (PR #2), so use a worktree there.

## What changed and why

Nothing yet: the build has not started. The branch holds only the approved spec.

## Decisions taken during the build

None yet. Owner decisions at spec approval are recorded in `plan.md` ("Owner decisions").

## Deviations from the spec

None yet.

## Known-shaky areas

- R9 ordering: the release file must be committed to `staging` before the promotion PR opens, and
  the CI step excludes commits that only touch `releases/`. Check this against a real promotion.
- R6 health reads: the three production hosts can briefly disagree mid-deploy; the generator stops
  rather than guessing.
