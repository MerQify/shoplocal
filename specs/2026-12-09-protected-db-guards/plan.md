---
id: protected-db-guards-live-hosts
title: "Write guards protect the live databases, not the retired ones (plan)"
audience: [dev]
type: spec
status: approved
version: "1.0.0"
updated: 2026-12-09
visibility: internal
summary: Point every row-writing script's deployed-database guard at the Merqify and AFC env files, so live staging, production and Aheed's cell are refused again.
tags: [safety, database, scripts, merqify-move]
related: [dev-environment]
---

# Write guards protect the live databases, not the retired ones (plan)

Issue #1825, part of #1338. Proposed and approved by the owner on 2026-12-09.

**Goal:** a row-writing script pointed by mistake at live ShopLocal staging or production, or at
Aheed's live cell, refuses before it builds a database client, as #490 intended. Today it runs.

## Why

Two guards stop scripts writing to a deployed database:

- `scripts/lib/protected-hosts.ts` (`assertNotDeployedDatabase`, #490), used by `prisma/seed.ts`
  (generated-catalogue path), `scripts/import-catalogue.ts`, `scripts/provision-vendor.ts`,
  `scripts/lib/dev-client.ts`, `scripts/verify-repository-injection.ts` and
  `scripts/migrate-to-new-neon.ts`.
- `lib/db-target-guard.ts` (`checkDestructiveTarget`), which nine verify scripts call with a
  hand-written list of URLs read from the env files: five under `scripts/`, four under `specs/`.
  `scripts/verify-unit-price-sort.ts` has its own copy of the host list.

All of them take the protected hosts from `secrets/staging.vars` and `secrets/production.vars`.
Since the Merqify move (#1341, 31 Oct 2026) those files name the **old** Neon endpoints
(`ep-empty-scene`, `ep-young-glitter`), which #1347 is about to delete. The live databases are in
`secrets/merqify-staging.vars`, `secrets/merqify-production.vars`, `secrets/afc-staging.vars` and
`secrets/afc-production.vars`, and the AFC files name them under `AFC_DIRECT_URL` /
`AFC_DATABASE_URL`, a key no guard reads. Nothing has gone wrong yet; the protection exists only on
paper.

The `db-target-guard` callers have a second weakness: when no file can be read, every forbidden
URL is `undefined` and `checkDestructiveTarget` allows the target. `assertNotDeployedDatabase`
already refuses in that case.

## Scope (this slice)

- **One list.** `scripts/lib/protected-hosts.ts` names the protected files and keys once: the four
  live files plus the two old ones (while they exist), with `DATABASE_URL`, `DIRECT_URL`,
  `AFC_DATABASE_URL` and `AFC_DIRECT_URL`. A missing file is skipped; no readable file at all still
  refuses.
- **One way in for the verify scripts.** A new export from `protected-hosts.ts` returns the
  `{ label, url }` list that `checkDestructiveTarget` takes, built from that one list, and throws
  when no protected file can be read. The nine callers and `verify-unit-price-sort.ts` use it
  instead of their own file names.
- **Dev-only scripts.** `scripts/verify-crawlability.ts` and `scripts/verify-delivery-areas.ts`
  accept only the old dev endpoint `ep-dry-morning`, so since #1340 they refuse the real dev
  branch. They switch to `assertNotDeployedDatabase`, like every other dev-only script.
- **Storage verifier.** `scripts/verify-storage-credentials.ts` checks
  `secrets/merqify-staging.vars` and `secrets/merqify-production.vars`. The Worker names
  (`aheed-store-staging`, `aheed-store-production`) are unchanged on the Merqify account.
- **Tests** that fail if any of the four live files' hosts is not refused, under either key pair,
  and if a `checkDestructiveTarget` caller names a `secrets/` file itself.

## Deliberately excluded

- **Deleting or editing the old `secrets/staging.vars` / `secrets/production.vars`.** They are
  gitignored local files the owner keeps; #1347 decides their fate. Keeping them in the list costs
  nothing and refuses the old hosts until the projects are gone.
- **`scripts/migrate-to-new-neon.ts` semantics.** Its target guard now refuses the new Merqify
  databases too. That is correct: the one-off copy is finished (#1341), and a re-run into a live
  database is exactly what the guard should stop. Its header comment is updated to say so.
- **`prisma/seed.ts`'s ordinary path.** A plain `npm run db:seed` is still unguarded, because
  `env-setup.md` documents seeding staging and production with it. Unchanged.
- **The other `nocaped.com` references** (hostnames in tests, docs and copy) are #1350.
- **Rotating the `ep-super-cherry` password printed during this slice's investigation.** That branch
  is retired; the owner rotates it or confirms it is deleted. Not code.

## Risk

Low. Every change makes a script refuse more often, never less. The test fixtures write temporary
`secrets/*.vars` files; no real secret is read by the test suite.
