# Structured release notes and human validation before release (build notes)

Tracking issue #1806. Standard MerQify/standards#3. Draft PR #1812 (base `staging`).

## State at 2026-12-07 (end of Build)

- **Stage: Build complete; Validate next, from a fresh context.** The owner approved the spec on
  2026-12-07 (`releases/` in this repo; owner runs staging checks by default; CI blocks from day
  one). Board item moved to In Progress.
- **Worktree:** `E:\GitRepositories\aheed-wt-1806`, branch `feature/1806-release-notes`, cut from
  `origin/staging` at `3abd9a4b`. Own `node_modules` (no junction); `kms/site-internal` has its own
  `node_modules` too.
- **Local results at the end of Build** (not independent; Validate re-runs them):
  `npm run typecheck`, `lint`, `format:check` clean; `npx vitest run --maxWorkers=4` 539 files /
  7645 tests passed, 9 skipped; `kms:validate` 0 failing; `kms:coverage` baseline matches;
  `kms:build-index` committed; `kms:assemble:internal` plus `next build` in `kms/site-internal`
  exit 0.
- **Integration check run during Build:**
  `npm run release:notes -- --from 25eeb83 --to 0038093 --stdout` lists the same five change
  commits, PRs and issues as #1807 (`eb2fca8b` #1802/#1801, `ae0215a4` #1448/#1445, `76621d00`
  #1496/#1495, `e90afd50` #1770/#1769, `3d0bee5b` #1809/#1808), the three promotion merges
  (#1803, #1805, #1810), and flags `.github/workflows/deploy-production.yml`.
  `npm run release:notes -- --check releases/2026-12-07-0038093.md` exits 0.

## What changed and why

- **Templates (R3, R5).** `specs/templates/feature-spec/validation.md` gains `## Staging checks`
  (one `### SC-n: title` per check; Covers, Prerequisites, Automated tests lines; numbered steps,
  each with `*Expected:*`). `specs/templates/release-notes.md` is new: front-matter (`from`, `to`,
  `promotion`, `release-issue`), the eleven sections in the owner's order and a traceability
  table, with `{{field}}` placeholders the generator fills. `specs/templates/` is excluded from the
  KMS walk, so its placeholders do not fail `kms:validate`.
- **`scripts/sdd-staging-checks.ts` (new, pure).** Parses and checks a slice's staging checks;
  holds `GATE5_FROM` and the shared `TEST_PATH` regex. Separate from `sdd-check.ts` because that
  file exits at module scope (same reason `sdd-promotions.ts` exists).
- **`scripts/release-notes-lib.ts` (new) and `scripts/release-notes.ts` (CLI) (R6-R8, R11).**
  `npm run release:notes` drafts; `-- --check <file>` (R7, R11); `-- --issue <file>` (R8). The lib
  takes an injected `Git` runner, so tests use a throwaway repository; the CLI does the health
  reads (3 tries per host) and file I/O.
- **`releases/2026-12-07-0038093.md`.** The #1807 body verbatim (title line and state dropped),
  with front-matter `promotion: 1810`, `release-issue: 1807`, `from: "25eeb83"`,
  `to: "0038093"`. Indexed in `ARTIFACT_INDEX.md`; `kms:coverage` needed no update because the
  file has front-matter.
- **`sdd:preclear` (R4).** For a slice under work dated on or after `GATE5_FROM`, `validation.md`
  must pass `stagingChecksProblems`.
- **`sdd:audit` (R10).** `auditReleaseFiles` in `sdd-promotions.ts`; `sdd-check.ts` reads every
  `releases/*.md` front-matter and reports after the roadmap promotion check.
- **`gates.yml` (R9).** "Gate 5 — release notes for a promotion" in `docs-gates`, after Gate 4,
  `if: github.base_ref == 'main'`.
- **Docs (R1, R2, R12).** `CLAUDE.md` "The five SDD gates" plus `Release` in the loop line;
  `specs/sdd-workflow.md` `## Release` between Ship and Document (final), intro and diagram
  updated, version 2.54.0; operator runbook `## Stage: Release`, preclear step 5, audit step 3, CI
  paragraph, version 1.3.0; `/ship` step 6, `/build-notes` step 1, `/validate` step 4; PR template
  gains the staging-checks box and a promotion-only Gate 5 block.
- **Tests.** `tests/release-notes.test.ts` (fixture repo: range, merge expansion, rendering,
  every `--check` rule, `--issue`, health resolution, helpers, the pilot's front-matter),
  `tests/sdd-check-staging-checks.test.ts`, `tests/release-notes-gate.test.ts` (workflow as text,
  as `pricing-review-workflow.test.ts` does), new cases in `tests/sdd-promotions.test.ts`.
- **This slice's own `validation.md` Staging checks** were rewritten from a table into the new
  heading format, so the slice models the rule (it is dated before `GATE5_FROM`, so not required).

## Decisions taken during the build

- **`GATE5_FROM = "2026-12-08"`** in `scripts/sdd-staging-checks.ts`, one constant for both the
  preclear rule and the audit rule. The spec says "the day this slice merges to `staging`", which
  is unknown at Build. **Set it to the real merge date at Ship.**
- **Promotion merges are expanded.** When `to` is a `main` commit, each first-parent merge is
  replaced by the commits it brought (`^from ^merge^1 merge^2`, up to 3 levels), recorded as
  `promotedBy`. That makes the pilot range (`25eeb83..0038093`, all merges) produce the slices, and
  makes the CI range work whether its end is the PR head or a merge.
- **CI ends the range at `github.event.pull_request.head.sha`**, not `HEAD` (the synthetic PR merge
  commit).
- **Staging checks are renumbered per release** as `RC-1…n` in slice order, each noting its source
  (`From specs/<slice>/validation.md (SC-1)`), because every slice starts at SC-1.
- **Documentation-only commits bring no slice into the release** (`changeSlices`). A post-ship docs
  commit edits an older slice's build notes; without this, the pilot range pulled
  `2026-11-06-ios15-safari-compat` in as if it needed checks. Such commits are listed as
  "documentation only, covered by CI" without a `TODO(release)`. The documentation path list is
  `DOC_PATH` in the lib.
- **Requirement lines** are read in three forms: `R1.`, `- **R1:**`, and, for slices without IDs,
  plain top-level bullets.
- **Test paths** must start with a source directory (`tests/`, `lib/`, `app/` …), so a pinned link
  `…/blob/<sha>/tests/x.test.ts` yields the repository path.
- **The secret rule** fails on `DATABASE_URL`, `DIRECT_URL`, or any `*SECRET*`, `*PASSWORD*`,
  `*TOKEN*`, `*API_KEY*`, `*ACCESS_KEY*`, `*PRIVATE_KEY*` name followed by `=` or `:` and 4+
  non-space characters. Naming a key without a value passes (the pilot does this).
- **Added `--stdout`** to the draft command so the R6 integration check can run without writing a
  file. Not in the spec; a flag on the same command.
- **The draft refuses to overwrite** an existing `releases/` file.
- **Production hosts** are a constant in `scripts/release-notes.ts` (the three hosts the two deploy
  jobs serve).

## Deviations from the spec

- **R9 / R7 exemption is wider than "only touches `releases/`".** The exempt commit is one that
  touches a `releases/` file and otherwise only `CHANGELOG.md` (`isReleaseFileCommit`). Reason: the
  release file reaches `staging` by PR, every PR into `staging` must change `CHANGELOG.md` (Gate 4),
  and a squash commit's SHA cannot be cited by the file it adds. Under the literal rule no promotion
  could ever pass.
- **The exemption applies in `--check` everywhere**, not only in CI, so a local check and the CI
  step agree.
- None other.

## Known-shaky areas

- **The Aheed launch promotion on 10 Dec 2026.** If this merges to `staging` before then, the launch
  promotion PR runs this branch's `gates.yml` and **fails Gate 5 unless it carries a passing
  release file**. Options for the owner at Ship: merge after the launch promotion, or write the
  launch release file (it would then follow the rule). Do not merge to `staging` without asking.
- **`GATE5_FROM` must be set at Ship** (see Decisions). If left at `2026-12-08` and the merge is
  later, slices dated in between on other branches become subject to the rule early.
- **R9 is unproven against a real promotion.** The step is checked as text only. Validation's
  "throwaway PR into `main`" row is post-merge. Watch: `npm run --silent` inside a CI loop,
  `--diff-filter=AM` missing a renamed release file, and `git fetch origin main` on a full clone.
- **Release file ordering** (from the spec stage): the file must reach `staging` before the
  promotion PR opens, and anything merged to `staging` after it makes `--check` fail with "omits
  commit". That is intended, but it means a last-minute fix needs a second docs PR.
- **Health reads:** a transient reset happened during Build (one host refused once); the CLI retries
  three times, then stops. The generator never guesses.
- **`DOC_PATH`** decides what counts as documentation. A code change inside `kms/` (the docs site's
  own code) or `.claude/commands/` is treated as documentation. Judge whether that is acceptable.
- **R13 not started.** It happens only after this merges to `staging`, from a worktree of the
  standards clone (that clone is on `feature/decision-register`, PR #2).
- **R4's `/validate` half is prose** (the command file); only `sdd:preclear` enforces it in code.
- **Validation will be the first independent run**; everything above was measured by the context
  that wrote it.

## Validation run 1 (2026-12-08): FAILED on R9

**Not independent:** run in the same session that built the slice, on Opus, at the owner's
request (no `/clear`, no model switch).

- **Passed:** R1, R2, R3, R5 (review); R4, R6, R7, R8, R10, R11 (unit tests present and green);
  R6 integration (`--from 25eeb83 --to 0038093` lists #1807's five change commits, their PRs and
  issues, the three promotions, and flags `deploy-production.yml`; pilot `--check` exits 0);
  R12 (all five docs; `kms:assemble:internal` and `kms/site-internal` `next build` exit 0 on
  `de9badf1`); R14; R15 (lint, `tsc --noEmit`, `format:check` clean; vitest `--maxWorkers=4`
  539 files / 7645 passed, 9 skipped). `sdd:preclear` 0; `kms:validate` 0; `kms:coverage`
  baseline matches; `sdd:audit` 1 with the single expected in-flight gap (this slice's roadmap
  row). PR #1812 CI green (Gate 5 skipped, base `staging`).
- **Failed: R9.** In `docs-gates`, Gate 4 runs `git fetch origin "${{ github.base_ref }}" --depth=1`
  before Gate 5. On the full clone `actions/checkout` made, that fetch turns the repository
  **shallow** (reproduced on a throwaway repo: `is-shallow-repository` false → true, and a later
  plain `git fetch origin main` leaves it shallow). `main`'s tip is a promotion merge that
  `staging` does not contain (true today: `origin/main` is not an ancestor of `origin/staging`),
  so after the graft there is no merge base: `git diff origin/main...$HEAD_SHA` fails (no files
  found → "no releases/*.md changed") and `origin/main..$HEAD_SHA` lists all of `staging`'s
  history, so `--check` would report every old commit as omitted. **Every promotion would fail
  Gate 5, even with a correct release file.** The text-only test in
  `tests/release-notes-gate.test.ts` cannot see this.
  Fix for `/fix`: drop `--depth=1` from Gate 4's fetch (checkout already has full history), or have
  Gate 5 run `git fetch --unshallow origin` when `git rev-parse --is-shallow-repository` is
  `true`; add a test asserting no step in `docs-gates` fetches with `--depth`.
- **Unverified:** R9's CI half (throwaway PR into `main`) is post-merge by design; R13 is post-merge.
  SC-1 to SC-3 run at the first real promotion.
- **Process note, not a defect:** filling `release-issue` and later `promotion` each needs another
  docs PR to `staging`; the `isReleaseFileCommit` exemption keeps those from failing `--check`.

## Fix 1 (2026-12-08): R9, Gate 4's depth-limited fetch

- **Root cause fixed, no row loosened.** `gates.yml` Gate 4 now runs
  `git fetch origin "${{ github.base_ref }}"` without `--depth=1` (comment says why).
  `actions/checkout` already fetches full history (`fetch-depth: 0`), so Gate 4 loses nothing;
  its own `origin/<base>...HEAD` diff worked shallow only because the PR merge commit's first
  parent is the base tip.
- **New test** in `tests/release-notes-gate.test.ts`: `docs-gates` keeps `fetch-depth: 0` and no
  `git fetch` in it uses `--depth`. It fails against the old workflow (checked by stashing the
  fix) and passes with it.
- **Replayed** the fixed sequence on the throwaway repository: the clone stays non-shallow, the
  merge base is found, and `origin/main..staging` lists only the unpromoted commits.
- Still unproven against a real promotion PR (the post-merge throwaway PR into `main` row).
- CHANGELOG entry notes the Gate 4 change, since it alters what CI fetches on every PR.

## Validation run 2 (2026-12-08, after Fix 1): PASSED

**Not independent** (same session as Build, on Opus, at the owner's request). From the top on
`d8b374c0`: lint, `tsc --noEmit`, `format:check` clean; vitest `--maxWorkers=4` 539 files / 7646
passed, 9 skipped (the new gate test included); R6 integration lists #1807's five change commits;
pilot `--check` 0; `sdd:preclear` 0; `sdd:audit` 1 with only this slice's expected roadmap gap;
`kms:validate` 0; `kms:coverage` baseline matches; `kms:assemble:internal` and `kms/site-internal`
`next build` 0. Review rows (R1-R3, R5, R12) unchanged since run 1 (the fix touched only
`gates.yml`, `CHANGELOG.md`, this file and the gate test). PR #1812 CI green on `d8b374c0`,
including Gate 4 without `--depth`.
**Still unverified:** R9's CI half (throwaway PR into `main`, post-merge), R13 (post-merge),
SC-1 to SC-3 (first real promotion).

## Ship (2026-12-08)

- **Owner chose to merge to `staging` now**, before the 10 Dec Aheed launch promotion. So the launch
  promotion is the first under gate 5: it needs `npm run release:notes`, every `TODO(release)`
  filled, the file merged to `staging` by a docs PR, a release issue, and its PR carries this
  slice's code too.
- **`GATE5_FROM` stays `2026-12-08`**: that is the merge day, as the spec asks.

## After Ship (2026-12-08)

- **R9 verified live:** throwaway PR #1813 (`staging` -> `main`, closed unmerged) failed Gate 5 with
  `omits commit 3abd9a4b` and `omits commit 7514d229`, so the range was exactly the unpromoted commits.
- **R13** is tracked as #1814.
- Sanity checks: `operator-runbook.md` -> Stage: Release, and on #1806.
