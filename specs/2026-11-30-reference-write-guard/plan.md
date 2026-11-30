---
id: reference-write-guard
title: "Reference database: refuse a read-only write target, check both URLs (plan)"
audience: [dev]
type: spec
status: draft
version: "1.0.0"
updated: 2026-11-30
visibility: internal
summary: "Closes #1123. The monthly reference sync checks that UK_LOCATION_REF_DIRECT_URL names a writable primary before it migrates or imports; the coverage verifier reports the direct and the pooled URL separately; the deploy workflows stop reading a GitHub secret that exists in neither environment."
tags: [reference-data, ci, p10]
related: ["#1123", "#1323", "#1339"]
---

# Reference database: refuse a read-only write target, check both URLs (plan)

**Goal:** `#1123` found `UK_LOCATION_REF_DIRECT_URL` pointing at a read replica. The October move
(`#1323`, `#1339`) rebuilt the reference database (`ep-late-mud`) and repointed both GitHub secrets
at its primary, and the 2026-11-03 scheduled run succeeded. That run changed nothing (both datasets
"unchanged"), so it proves nothing about writability, and nothing stops the same mistake recurring:
it would surface only on the first month a dataset changes. This slice adds that guard and the two
repository follow-ups `#1123` named. No schema change, no new dependency, no secret change.

**Owner decision (2026-11-30):** a single non-production reference branch, `stagin-dev`
(`ep-flat-recipe`), for local work; the owner pointed `.env`, `.dev.vars`, `secrets/merqify-staging.vars`
and `secrets/staging.vars` at it (`secrets/afc-staging.vars` still names production's). Staging's deployed Worker and GitHub secret still read production's reference database; no
separate staging branch.

## Approach

1. A pure check, `scripts/lib/reference-target.ts`: given the direct URL, refuse when it is absent,
   unparseable, or a `-pooler` host. Unit-tested.
2. `scripts/check-reference-write-target.ts --env-file <file>`: the pure check, then one read-only
   query, `select pg_is_in_recovery(), current_setting('transaction_read_only')`. Refuses a
   replica or a read-only session with a message naming the fix. Prints the host only.
3. `sync-reference-data.yml` runs it after materialising the env file and before
   `ref:migrate`.
4. `verify-reference-coverage.ts` runs its coverage check once per configured URL — direct, then
   pooled when set — each labelled with its role, host and primary/replica, and fails if either
   fails.
5. The four "Generate Prisma clients" steps in the two deploy workflows pass
   `secrets.UK_LOCATION_REF_DIRECT_URL` for both variables, as the sync workflow already does.
6. Docs: `env-setup.md` (the dev reference branch, the guard), CHANGELOG.

## Not chosen

- A zod `.refine()` in `lib/config.ts`: both keys are `optional()` on purpose (an absent reference
  database degrades, it does not crash), and the runtime never uses the direct URL.
- Requiring the direct and pooled URLs to name the same endpoint: a pooled replica is a legitimate,
  even ideal, runtime target (`#1123`).
