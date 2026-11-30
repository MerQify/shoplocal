---
id: reference-write-guard-validation
title: "Reference database write guard (validation)"
audience: [dev]
type: spec
status: draft
version: "1.0.0"
updated: 2026-11-30
visibility: internal
summary: "How #1123's guard is proved: unit tests, the guard against the dev reference branch, a pooled URL and a missing flag, and the coverage verifier against the dev branch."
tags: [reference-data, ci, p10]
related: ["#1123"]
---
# Reference database write guard (validation)

**Run 2026-11-30, in the building session (not independent).** The owner ran `/validate` in place
rather than after a Clear; every row was checked against the artifact and live output, not the
build notes. One `/fix`: the CHANGELOG, `env-setup.md` and `plan.md` said "the staging vars files"
use `stagin-dev`, but `secrets/afc-staging.vars` still names production's; corrected, then
re-validated from the top.

- [x] `npm run lint`, `tsc --noEmit`, `format:check` pass; `npm run build` passes (including
      `check-client-syntax`). `npx vitest run --maxWorkers=4`: 535 files / 7499 tests pass; four
      files fail locally for reasons outside this branch — three icon files cannot resolve
      `lucide-react` from the shared `node_modules` (another session's uncommitted `package.json`),
      and `assistant-launcher.test.tsx` times out on every local run. Branch touches no dependency;
      CI's clean `npm ci` is the authority.
- [x] R1 unit tests: absent, blank, unparseable and `-pooler` refused; a direct host accepted; a
      name merely containing "poolers" accepted (`tests/reference-write-guard.test.ts`, 8 pass).
- [x] R2 against `.dev.vars` → `ep-flat-recipe-zaemdkin… is a writable primary`, exit 0, host only.
- [x] R2 against a scratch file holding the pooled URL as the direct one → `REFUSED … names a
      pooled host`, exit 1, before any query.
- [x] R2 with no `--env-file` → `REFUSED — --env-file <file> is required`, exit 1 (R3).
- [x] R5 against `.dev.vars` → `=== direct -> … (primary) ===` and
      `=== pooled -> …-pooler… (primary) ===`, both MK/RG covered, exit 0.
- [x] R4/R6 source tests pass; `git grep 'secrets.UK_LOCATION_REF_DATABASE_URL' -- .github` finds
      nothing.
- [ ] **Unverified:** R2 against a real replica. No non-production replica exists; the refusal is
      the same query's other value. Production's direct URL being a primary awaits the owner's
      `node misc/probe-ref.mjs secrets/merqify-production.vars` (production credentials; blocked
      for the assistant).
- [x] Docs: `kms:validate`, `kms:check-generated`, `kms:assemble:internal` and a
      `kms/site-internal` `next build --webpack` pass.
- [x] R8: `env-setup.md` v1.41.0 documents the dev branch and the guard; CHANGELOG has the `#1123`
      entry.
