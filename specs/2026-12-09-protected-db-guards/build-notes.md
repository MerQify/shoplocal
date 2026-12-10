# Write guards protect the live databases, not the retired ones (build notes)

Built 9 Dec 2026 in worktree `E:\GitRepositories\shoplocal-wt-1825` (branch
`feature/1825-protected-db-guards`), `node_modules` through a junction to the main checkout (no
schema change, so no `prisma generate`).

## What changed and why

- `scripts/lib/protected-hosts.ts`: `PROTECTED_VAR_FILES` lists the four live files first
  (`merqify-staging`, `merqify-production`, `afc-staging`, `afc-production`) and keeps the two old
  ones. `HOST_KEYS` adds `AFC_DATABASE_URL`/`AFC_DIRECT_URL` and is now exported. New
  `protectedTargets()` builds the `{ label, url }[]` list for `checkDestructiveTarget` from the same
  files and keys, and throws when no file can be read. The refusal messages say "a deployed
  database" and "None of … could be read" instead of naming two files.
- The nine `checkDestructiveTarget` callers (five in `scripts/`, four in `specs/`) call
  `checkDestructiveTarget(target, protectedTargets())`. Their private `readVar`/`readSecret`
  helpers and now-unused `readFileSync`/`parseEnvFile` imports are gone.
- `scripts/verify-unit-price-sort.ts`: its private copy of the host list is replaced by
  `assertNotDeployedDatabase`.
- `scripts/verify-crawlability.ts`, `scripts/verify-delivery-areas.ts`: the `ep-dry-morning`
  allow-list is replaced by `assertNotDeployedDatabase`, exit code 2 kept.
- `scripts/verify-storage-credentials.ts`: staging/production targets read the Merqify files.
- Comments in `lib/db-target-guard.ts`, `scripts/migrate-to-new-neon.ts` and
  `verify-ai-plan-mode.ts` updated.
- `tests/protected-hosts.test.ts`: pins the file list; one test per live file in direct and pooled
  form (one AFC file under each `AFC_*` key); a partial-files case; `protectedTargets` count and
  refusal; a source scan that every `checkDestructiveTarget` caller under `scripts/`/`specs/` uses
  `protectedTargets()` and names no `secrets/*.vars` file.

## Decisions taken during the build

- **The R5 function lives in `scripts/lib/protected-hosts.ts`, not `lib/db-target-guard.ts`.**
  `lib/` is app code that ships to the Worker; reading `secrets/` files belongs with the scripts.
  `checkDestructiveTarget` stays pure.
- **Labels are `<file> <key>`** (e.g. `secrets/afc-production.vars AFC_DIRECT_URL`), so a refusal
  names exactly which file matched, instead of the old "the STAGING database".
- **Dev-only scripts lost their allow-list rather than gaining a new endpoint.** An allow-list breaks
  every time the dev branch is reset (it already broke at #1340); a deny-list on deployed hosts is
  what every other dev-only script uses.
- The bulk caller rewrite was done by a one-off Node script (scratchpad), then each diff read.
  `git diff --numstat` shows 2 added / 27-30 removed per caller, as expected.

## Deviations from the spec

None.

## Known-shaky areas

- **The R6 source scan matches on text**: a future caller that builds its list some other way but
  happens to contain the string `protectedTargets()` would pass. Good enough for a guard against
  drift; not proof.
- **AFC keys are read from every protected file**, not only the AFC ones. Harmless (no other file
  has them) and simpler.
- **`verify-storage-credentials.ts`'s `dev.vars` row intermittently prints "unreachable: fetch
  failed"** on this machine (ECONNRESET, seen three times on 9 Dec, passed on retry). Not caused by
  this slice; the same row passed earlier the same day.

## Evidence (Build, same session; not independent)

- `npx vitest run tests/protected-hosts.test.ts tests/db-target-guard.test.ts`: 29 passed.
- Full `npx vitest run --maxWorkers=4`: 543 files passed, 1 skipped; 7664 tests passed.
- `lint`, `typecheck`, `format:check`: exit 0.
- Real files (main checkout's `secrets/`, endpoint names only): `assertNotDeployedDatabase` REFUSED
  `ep-damp-snow`, `ep-dry-mouse`, `ep-shiny-thunder`, `ep-weathered-leaf` in direct and pooled form;
  allowed `ep-withered-wildflower` (dev). `protectedTargets()` returned 12 entries.
- `verify-delivery-areas.ts` with `DATABASE_URL` set to live staging: `REFUSING TO RUN … i.e. a
  deployed database`, exit 2, no query.
- `verify-storage-credentials.ts`: staging `shoplocal-images-staging` and production
  `shoplocal-images-production` both "credentials ACCEPTED"; both Workers IN SYNC.

## Validation run 1 (2026-12-10): PASSED, docs-site build unverified

**Not independent:** run in the same session that built the slice, on Opus, at the owner's
request (no `/clear`, no model switch).

- **R1-R6:** `tests/protected-hosts.test.ts` read against each row; every assertion validation.md
  names is present. Full `npx vitest run --maxWorkers=4`: 543 files / 7664 passed, 1 skipped. A
  first run on a loaded machine (810 s) reported 1 failed test, but its name was lost to a `tail`
  pipe. The rerun was green, so it is recorded as the known load flake, not proven to be one.
- **R7:** `secrets/` appears only in the header comment; imports `./lib/protected-hosts`.
- **R8:** no `ep-…` endpoint in either script; both call `assertNotDeployedDatabase` before
  connecting. Auto mode refused to run the integration half from this session, so the owner ran
  it: `verify-delivery-areas.ts` with `DATABASE_URL` from `secrets/merqify-staging.vars` printed
  `REFUSING TO RUN: ep-damp-snow… i.e. a deployed database` and exited 2, with no query. The
  script reads `DATABASE_URL`, not the `DIRECT_URL` the R8 row names (spec wording). The refusal
  lists every file read rather than the one that matched; that wording predates this slice.
- **R9:** dev, dev.vars, staging (`shoplocal-images-staging`) and production
  (`shoplocal-images-production`) all `credentials ACCEPTED`; both Workers IN SYNC.
- **R10:** headers of `protected-hosts.ts`, `db-target-guard.ts` and `migrate-to-new-neon.ts`
  read. The one "`staging.vars` and `production.vars`" left is the dated history line in
  `PROTECTED_VAR_FILES`'s comment.
- **R11:** `lint`, `tsc --noEmit`, `format:check` exit 0; vitest as above. `npm run build` exit 0
  (postbuild: 193 client files parse on Safari 15.4). `kms:validate`, `kms:check-generated`,
  `sdd:preclear` exit 0.
- **Real-file check (main checkout's `secrets/`):** REFUSED in direct and pooled form under every
  key present: `ep-damp-snow` (merqify-staging), `ep-dry-mouse` (merqify-production),
  `ep-shiny-thunder` (afc-staging, `AFC_*`), `ep-weathered-leaf` (afc-production, `AFC_*`).
  `.env`'s `ep-withered-wildflower` ALLOWED. `protectedTargets()` 12 entries.
- **Unverified:** the `kms/site-internal` Next build CLAUDE.md asks for after a `specs/` edit. It
  was stopped for low memory at Build and has not been rerun.
- **SC-1:** runs after the `staging` merge.
