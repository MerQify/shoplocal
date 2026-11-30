---
id: reference-write-guard-requirements
title: "Reference database write guard (requirements)"
audience: [dev]
type: spec
status: draft
version: "1.0.0"
updated: 2026-11-30
visibility: internal
summary: "Requirements R1-R8 for #1123: the write-target guard, its place in the sync workflow, per-URL coverage verification, the deploy-workflow secret fix and docs."
tags: [reference-data, ci, p10]
related: ["#1123"]
---

# Reference database write guard (requirements)

- **R1** `checkReferenceWriteUrl(url)` in `scripts/lib/reference-target.ts` is pure and returns
  `{ ok: true, host }` or `{ ok: false, reason }`. It refuses an absent or blank value, an
  unparseable URL, and a host containing `-pooler`.
- **R2** `scripts/check-reference-write-target.ts --env-file <file>` reads
  `UK_LOCATION_REF_DIRECT_URL` from the named file (via `scripts/lib/env-file.ts`), applies R1, then
  runs one `select` reporting `pg_is_in_recovery()` and `transaction_read_only`. It exits 1 when R1
  refuses, the query fails, the server is in recovery, or the session is read-only; otherwise it
  exits 0. It issues no write, and prints the host, never the URL.
- **R3** `--env-file` is required; without it the script exits 1 rather than defaulting to `.env`.
- **R4** `.github/workflows/sync-reference-data.yml` runs R2 against the materialised file after
  "Materialise the environment file" and before "Apply reference-database migrations".
- **R5** `scripts/verify-reference-coverage.ts` checks `UK_LOCATION_REF_DIRECT_URL` and, when set,
  `UK_LOCATION_REF_DATABASE_URL`, each separately: a header naming the role (`direct` / `pooled`),
  the host, and `primary` or `replica`, then the existing report. It exits non-zero when either
  check finds a problem. It stays read-only.
- **R6** Neither deploy workflow references `secrets.UK_LOCATION_REF_DATABASE_URL`; each
  "Generate Prisma clients" step sets both variables from `secrets.UK_LOCATION_REF_DIRECT_URL`.
- **R7** Tests: R1's cases, and source assertions for R4's step order and R6.
- **R8** `docs/developer-portal/env-setup.md` documents the dev reference branch and the guard;
  `CHANGELOG.md` has a `#1123` entry.
