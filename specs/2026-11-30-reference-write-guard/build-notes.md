---
id: reference-write-guard-build-notes
title: "Reference database write guard (build notes)"
audience: [dev]
type: spec
status: draft
version: "1.0.0"
updated: 2026-11-30
visibility: internal
summary: "What #1123's build changed, what was proved against the dev reference branch, and what stays unproved until the first live run."
tags: [reference-data, ci, p10]
related: ["#1123"]
---

# Reference database write guard (build notes)

Worktree: `E:\GitRepositories\aheed-wt-1123`, branch `feature/1123-reference-write-guard`.

## Grounding (2026-11-30)

- GitHub `UK_LOCATION_REF_DIRECT_URL` was replaced in both environments on 2026-10-30/31 (`#1339`),
  and the vars files for production name `ep-late-mud-…` (direct, no `-pooler`). The owner
  confirmed `ep-late-mud-zalcsvmm` is production's reference database.
- The 2026-11-03 scheduled sync succeeded, but both datasets were "unchanged … nothing to do", so it
  wrote nothing and proves nothing about writability. `prisma migrate deploy` reporting "No pending
  migrations" does not either.
- A read-only `pg_is_in_recovery()` probe of production's direct URL was blocked by the permission
  classifier (production credentials). It is handed to the owner as
  `node misc/probe-ref.mjs secrets/merqify-production.vars`.
- The owner created the dev reference branch `stagin-dev` (`ep-flat-recipe-zaemdkin`) and pointed
  `.env`, `.dev.vars`, `secrets/merqify-staging.vars` and `secrets/staging.vars` at it.
  `secrets/afc-staging.vars` still names `ep-late-mud`. Previously `.dev.vars` had named the dev
  **app** database as its reference direct URL, and `.env` the old replica.

## What changed and why

- `scripts/lib/reference-target.ts` (R1), `scripts/check-reference-write-target.ts` (R2, R3).
- `sync-reference-data.yml`: "Check the write target is a primary" step (R4).
- `verify-reference-coverage.ts`: body extracted to `checkDatabase(role, url, required)`, run for
  direct and, when set, pooled; problems prefixed with the role (R5).
- Both deploy workflows: four "Generate Prisma clients" steps (R6).
- `tests/reference-write-guard.test.ts` (R7): 8 tests.
- `env-setup.md` v1.41.0, `CHANGELOG.md` (R8).

## Decisions taken during the build

- `checkDatabase` prefixes each problem with its role, so a drift report says which URL drifted.
- The guard reads the file with `scripts/lib/env-file.ts` (tolerates the spaced `KEY = "value"` form, `#505`), not `dotenv`.
- The guard also refuses `transaction_read_only = on`, a second read-only shape cheap to catch in the same query.

## Deviations from the spec

None.

### Proved against the dev branch

- Guard on `.dev.vars` → `ep-flat-recipe-zaemdkin… is a writable primary`, exit 0.
- Guard on a scratch file holding the pooled URL as the direct one → `REFUSED … -pooler`, exit 1.
- Guard with no `--env-file` → exit 1.
- Verifier on `.dev.vars` → `=== direct -> … (primary) ===` and `=== pooled -> …-pooler… (primary) ===`,
  both MK/RG covered, exit 0.

## Known-shaky areas


- The replica refusal against a real replica. No non-production replica exists; the branch is the
  same query's other value.

## Local test run

`npx vitest run --maxWorkers=4`: 535 files / 7499 tests pass. Not caused by this branch:
`icon.test.tsx`, `icon-lucide-parity.test.ts` and `verify-icon-markup.test.tsx` cannot load
because the shared `node_modules` junction holds another session's `lucide-react` (the main
checkout's uncommitted `package.json`), and `assistant-launcher.test.tsx` times out on every local
run while passing in CI. This branch touches no dependency; CI runs a clean `npm ci`.
