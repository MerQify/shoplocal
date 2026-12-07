# Structured release notes and human validation before release (validation)

Tracking issue #1806. One row per requirement, same order as `requirements.md`.

## Validation steps

| Req | Testing area | How to verify |
|-----|--------------|---------------|
| R1  | Review | `CLAUDE.md` "The five SDD gates" lists gate 5 with the wording of R1. |
| R2  | Review | `specs/sdd-workflow.md` has `## Release` between `## Ship` and `## Document (final)` with the R2 order. |
| R3  | Review | `specs/templates/feature-spec/validation.md` has `## Staging checks` with ID, issue, prerequisites, steps with `*Expected:*`, and test links. |
| R4  | Unit | `tests/sdd-check-staging-checks.test.ts`: a fixture slice dated on/after the cut-over date without the section fails; with a step lacking `*Expected:*` fails; a complete one passes; an older slice without it passes. `npm run sdd:preclear` exits 0 on the branch. |
| R5  | Review | `specs/templates/release-notes.md` has the eleven sections in the owner's order and a traceability table. |
| R6  | Unit | `tests/release-notes.test.ts` against a fixture git repo: range listing with PR and issue numbers; slice requirements, staging checks and test links copied; CHANGELOG lines in range; each risky path flagged; unfillable sections marked `TODO(release)`; disagreeing health commits stop with both printed (health reads injected). |
| R6  | Integration | `npm run release:notes -- --from 25eeb83 --to 0038093` reproduces the commit list, issues and flags of #1807. |
| R7  | Unit | `--check` fails on `TODO(release)`, a missing test path, an omitted commit and an empty `release-issue`; passes on a complete fixture and on `releases/2026-12-07-0038093.md`. |
| R8  | Unit | `--issue` output has one checkbox per staging check, the post-release checks, an evidence table and the approval line. |
| R9  | Unit + CI | A test asserts the `gates.yml` step runs only when `github.base_ref == 'main'` and calls `release:notes --check`. After merge, a throwaway PR into `main` without a release file shows the check failing; it is closed without merging. |
| R10 | Unit | `tests/sdd-promotions.test.ts` gains cases: a post-cut-over promotion without a release file is a gap; with one naming it, cited; merged after the last release edit, pending. |
| R11 | Unit | `kms:validate` and `kms:coverage` exit 0 with `releases/`; `--check` refuses a fixture containing `DATABASE_URL=` with a value. |
| R12 | Review | Each listed doc describes the Release steps; `kms:assemble:internal` and the `kms/site-internal` Next build succeed. |
| R13 | Review | A MerQify/standards PR copies the four items, linked from #1806. |
| R14 | Review | `CHANGELOG.md` has an `[Unreleased]` entry. |
| R15 | Unit | `npm run lint`, `typecheck`, `format:check`; `npx vitest run --maxWorkers=4` passes. |

## Staging checks

This slice changes the process, not the storefront, so its staging check is the next real release.

### SC-1: The generator drafts the next release

- **Covers:** #1806
- **Prerequisites:** a clone with `origin/staging` fetched; production reachable on `/api/health`.
- **Automated tests:** `tests/release-notes.test.ts`

1. At the first promotion after this merges, run `npm run release:notes`.
   *Expected:* it names the production commit, and writes a `releases/` file listing every slice
   in the release, with `TODO(release)` only in the judgement sections.

### SC-2: The promotion PR waits for finished notes

- **Covers:** #1806
- **Prerequisites:** the draft release file from SC-1.
- **Automated tests:** `tests/release-notes-gate.test.ts`

1. Open the promotion PR before the release file is finished.
   *Expected:* the `docs-gates` release-notes step fails on the PR.
2. Finish the file, fill `release-issue`, and merge it to `staging` by PR.
   *Expected:* the step passes on the promotion PR.

### SC-3: Someone else can run the release from the issue alone

- **Covers:** #1806
- **Prerequisites:** the release issue, created from `npm run release:notes -- --issue <file>`.
- **Automated tests:** none; this is the human half.

1. Hand the release issue to someone who did not build the release.
   *Expected:* they run every staging check from the issue and the notes alone, and record the
   results. Note anything they had to ask.
