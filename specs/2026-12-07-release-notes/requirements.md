# Structured release notes and human validation before release (requirements)

Tracking issue #1806; standard MerQify/standards#3. Proposed and approved by the owner on
2026-12-07. Every `staging` → `main` promotion carries structured release notes, human checks
run on staging with recorded evidence, and an approval, so the chain **requirement → issue → code →
automated tests → manual staging validation → evidence → approval → production** is traceable for
every release. Automated tests alone are not enough to release. The first release in this format
was written by hand (#1807); this slice makes it the standard and automates the mechanical parts.

**The rule**

R1. `CLAUDE.md` lists a fifth non-negotiable gate, **"Human validation before release"**: a
    promotion reaches production only with a release-notes file, staging checks run by a person
    with results recorded in a release issue, and the owner's approval of the production run
    linking that issue.
R2. `specs/sdd-workflow.md` has a **Release** section (between Ship and Document (final)) giving
    the order: generate notes → finish and commit them to `staging` by PR → open the release issue
    → human runs the staging checks → open the promotion PR → owner merges and approves the run
    with the issue linked → post-release checks recorded in the issue → issue closed.

**Per-slice input**

R3. `specs/templates/feature-spec/validation.md` has a **Staging checks** section. Each check has
    an ID, the issue it covers, prerequisites (accounts by role, never a secret value), numbered
    steps with an `*Expected:*` result on every step, and links to the automated tests behind it.
R4. `/build-notes` writes the slice's staging checks; `/validate` fails a slice whose
    `validation.md` has no Staging checks section or a step without an `*Expected:*` result.
    `npm run sdd:preclear` enforces this for slice folders dated on or after the day this slice
    merges to `staging`; older slices are not back-filled.

**Release notes**

R5. `specs/templates/release-notes.md` carries the owner's eleven sections in order (summary;
    resolved issues; manual sanity checks; step-by-step instructions; unit test references;
    regression testing; test data and prerequisites; known issues and limitations; impact
    assessment; deployment and rollback; evidence and sign-off) plus a traceability table.
R6. `npm run release:notes` writes `releases/<YYYY-MM-DD>-<short-sha>.md` from the template:
    - `from` defaults to the commit `/api/health` reports on every production host, and the
      command stops with both values printed if the hosts disagree; `--from <sha>` overrides.
    - `to` defaults to `origin/staging`; `--to <ref>` overrides.
    - It lists every first-parent commit in `from..to`, with its PR and issue numbers.
    - For each, it copies the slice's requirements, staging checks and test links, and the
      `CHANGELOG.md` lines added in the range.
    - It flags every changed path under `prisma/migrations/`, `wrangler.toml`,
      `workers/*/wrangler.toml`, `.github/workflows/`, `package.json` dependencies and `lib/config`
      in the impact and deployment sections.
    - Anything it cannot fill is marked `TODO(release)`.
    It uses git only (no network beyond the health reads), so it is covered by fixture tests.
R7. `npm run release:notes -- --check <file>` exits non-zero when the file contains
    `TODO(release)`, cites a test path that does not exist at `to`, omits a commit in its range,
    or has an empty `release-issue` front-matter field.
R8. `npm run release:notes -- --issue <file>` prints a release-issue body: one checkbox per staging
    check, the post-release checks, an evidence table and the approval instruction. Creating the
    issue stays a separate, visible `gh issue create` step.

**Enforcement and audit**

R9. `gates.yml` fails a pull request whose base is `main` unless a `releases/*.md` file changed in
    the PR passes `--check` and cites every first-parent commit in `main..HEAD`, excluding commits
    that only touch `releases/`. It sits beside the Gate 4 step, because it needs
    `github.base_ref`.
R10. `npm run sdd:audit` reports a promotion merged on or after this slice's merge date as a gap
    unless a `releases/*.md` file names it in its `promotion` front-matter. A promotion merged after
    the last such edit is a carry-forward, as for roadmap rows.
R11. Release files carry front-matter that `kms:validate` and `kms:coverage` accept, and contain no
    secret values (`release:notes --check` refuses known secret key names followed by a value).

**Documentation and the standard**

R12. `docs/developer-portal/sdd/operator-runbook.md`, `.claude/commands/ship.md`,
    `build-notes.md`, `validate.md` and `.github/pull_request_template.md` describe the new steps.
R13. After this slice merges to `staging`, the same rule, templates and workflow section are copied
    to MerQify/standards by PR (CONSTITUTION fifth gate, `sdd/templates/release-notes.md`,
    `sdd/templates/feature-spec/validation.md`, `sdd/sdd-workflow.md`), because ShopLocal's copy
    is authoritative until ShopLocal points at the standards repository.

R14. `CHANGELOG.md` updated (Gate 4).
R15. `lint`, `typecheck`, `test`, `format:check` all remain green after this slice.
