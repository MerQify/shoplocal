---
id: release-notes-human-validation
title: "Structured release notes and human validation before release (plan)"
audience: [dev]
type: spec
status: approved
version: "1.0.0"
updated: 2026-12-07
visibility: internal
summary: A fifth gate and the tooling for it, so every promotion has structured release notes, human staging checks, recorded evidence and an approval.
tags: [sdd, release, validation, ci]
---

# Structured release notes and human validation before release (plan)

**Goal:** someone who did not build a release can read its notes, follow the steps on staging,
record what they saw, and decide whether it is ready, and every promotion leaves that record
behind. Proposed by the owner on 2026-12-07 (#1806, MerQify/standards#3).

## Why

Before this, a release was a promotion PR plus green CI. `validation.md` is written for the
developer, CI proves the code does what the tests say, and the release gate (#1801) only records
*that* the owner approved, not *what was checked*. The hand-written pilot (#1807) showed the gap
straight away: writing the steps a customer would follow turned up a real fault, a rate-limited
customer being told the password was wrong (#1808), that 7599 passing tests had not caught.

## Design

**Write the human checks with the slice, assemble them per release.** Each slice already has
`requirements.md` and `validation.md`. Adding a Staging checks section there means the steps are
written while the work is fresh, by whoever built it, and checked at `/validate`. A release then
mostly collects them. Writing the steps once at release time, for several slices at once, is
where knowledge is lost.

**The generator does the mechanical parts only.** `release:notes` finds the range (production
commit from `/api/health` to `origin/staging`), the commits, PRs, issues, slice folders, changelog
lines, test links and risky paths. It does not judge regression risk, impact or rollback, it marks
those `TODO(release)` with what it found, and `--check` refuses to pass until a person or the
assistant has filled them. Git only, so it is fully testable against fixtures, in the style of
`scripts/sdd-promotions.ts`.

**Evidence lives in a GitHub issue.** On GitHub Free, an issue gives checkboxes, comments,
screenshot attachments and a permanent link, and the release gate's approval comment can point to
it. No new service.

**CI checks the notes exist and are complete; people check the release.** `gates.yml` refuses a
promotion PR without a finished release file covering every commit. CI cannot see whether the
staging checks were actually run, so that stays a human record in the issue, and the owner's
approval is the sign-off.

**Ordering at release time.** The release file is committed to `staging` by a small docs PR
before the promotion opens, so the promotion PR carries it. The `promotion` and `release-issue`
front-matter are filled in as the numbers become known; `sdd:audit` treats a missing `promotion`
value like a missing roadmap row, a carry-forward until the next docs PR.

## Scope

- `CLAUDE.md` gate 5; `specs/sdd-workflow.md` Release section; operator runbook; `/ship`,
  `/build-notes`, `/validate`; PR template.
- Templates: `specs/templates/feature-spec/validation.md` (Staging checks),
  `specs/templates/release-notes.md` (new).
- `scripts/release-notes.ts` and `scripts/release-notes-lib.ts` (pure logic, importable by tests),
  `npm run release:notes`; tests with fixture repos.
- `scripts/sdd-check.ts` (Staging checks presence for new slices) and `scripts/sdd-promotions.ts`
  (release file per promotion).
- `gates.yml`: one step beside Gate 4.
- `releases/` directory with front-matter; `kms:coverage -- --update` scoped to it.
- The pilot's notes (#1807) committed as `releases/2026-12-07-0038093.md`, the first example.
- After merge to `staging`: a MerQify/standards PR copying the rule and templates (R13).

## Not in scope

- No change to the release gate, the deploy jobs or the environments.
- No automated browser testing. The staging checks are run by a person on purpose.
- No back-filling of older slices' Staging checks.
- No secrets in release files. Test data names accounts by role and says where the owner keeps
  the value.
- Cobra Smash and Studio adopt the standard from MerQify/standards on their own schedules.

## Owner decisions

**Approved by the owner on 2026-12-07, with the recommended options below; build to start as soon as
possible.** Do not merge the `gates.yml` step (R9) in a way that could block Aheed's launch
promotion on 10 Dec 2026: if the build lands before then, follow the release notes by hand for
that promotion, as for #1807.

### Options (recommendation first)

1. **Where release files live:** in this repository under `releases/` (recommended), so CI and
   `sdd:audit` can check them and the KMS can render them. The repository is public; release
   files carry no secrets. Alternative: private `MerQify/docs`, which CI here cannot read.
2. **Who runs staging checks:** the owner by default, or anyone the owner names in the release
   issue.
3. **Blocking from day one:** yes (recommended). Promotions are few and the pilot exists.

## Timing and risk

Build after the Aheed launch on 10 Dec 2026. The CI step only affects PRs into `main`, so a fault
in it blocks a promotion, not a feature merge; reverting the step restores the old path. Until
the CI step merges, the rule is followed by hand, as for #1807.
