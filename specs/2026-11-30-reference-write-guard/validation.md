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

- [ ] `npm run lint`, `typecheck`, `format:check`, `npx vitest run --maxWorkers=4` pass.
- [ ] R1 unit tests: absent, blank, unparseable and `-pooler` refused; a direct host accepted.
- [ ] R2 against `.dev.vars` (dev branch `ep-flat-recipe`) → exit 0, prints `primary`, host only.
- [ ] R2 against a scratch file whose direct URL is the dev branch's **pooled** URL → exit 1,
      reason names `-pooler`, no query attempted.
- [ ] R2 with no `--env-file` → exit 1 (R3).
- [ ] R5 against `.dev.vars` → two labelled sections (direct, pooled), both OK, exit 0.
- [ ] R4/R6 source tests pass; `git grep 'secrets.UK_LOCATION_REF_DATABASE_URL' .github` is empty.
- [ ] Not provable locally: R2 against a real replica. The query and its `true` branch are the same
      code path; the production run is the first live use. The owner's production probe
      (`misc/probe-ref.mjs`) is the independent check that production's direct URL is a primary.
- [ ] Docs: `kms:validate`, `kms:check-generated`, `kms:assemble:internal` and a `kms/site-internal`
      build.
