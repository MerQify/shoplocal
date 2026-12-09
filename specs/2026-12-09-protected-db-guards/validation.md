# Write guards protect the live databases, not the retired ones (validation)

Lean testing: unit tests on the guard module carry the weight; one real run against the local env
files proves the live hosts are refused without touching any database.

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1  | Unit | `tests/protected-hosts.test.ts` asserts the exported file list equals the six paths in R1. |
| R2  | Unit | Same file: a fixture `afc-production.vars` with only `AFC_DIRECT_URL` makes that host refused. |
| R3  | Unit | Same file: one test per live file (merqify-staging, merqify-production, afc-staging, afc-production) expects `assertNotDeployedDatabase` to throw `REFUSING TO RUN` for its direct host and for its `-pooler` host. |
| R4  | Unit | Same file: an unlisted host returns normally; with only one file present the others are skipped; with no files it throws "could not be read". |
| R5  | Unit | Same file: the R5 function returns one entry per key present across the fixtures, and throws when no file exists. |
| R6  | Unit | A test lists every `.ts` under `scripts/` and `specs/` containing `checkDestructiveTarget(`, and fails if any contains a `secrets/<name>.vars` literal or does not import the R5 function. |
| R7  | Inspect | `grep -n "secrets/" scripts/verify-unit-price-sort.ts` prints only comment lines, and the file imports from `./lib/protected-hosts`. |
| R8  | Integration | `grep -nE "ep-[a-z]+-[a-z]+" scripts/verify-crawlability.ts scripts/verify-delivery-areas.ts` prints nothing. With `.env` on the dev branch, `DIRECT_URL=<merqify staging direct, from secrets/merqify-staging.vars> npx tsx scripts/verify-delivery-areas.ts` exits non-zero with `REFUSING TO RUN` and makes no query (the host is never printed in full). |
| R9  | Integration | `npx tsx scripts/verify-storage-credentials.ts`: the staging and production rows name `shoplocal-images-staging` / `shoplocal-images-production` and say `credentials ACCEPTED`. |
| R10 | Inspect | Read the header comments of `protected-hosts.ts`, `db-target-guard.ts` and `migrate-to-new-neon.ts`. |
| R11 | Unit | The four commands exit 0; vitest reports no failed files. |

Real-file check (build and validate): with the owner's real `secrets/` present, a short
`npx tsx -e` call to `assertNotDeployedDatabase` for each live endpoint (read from the files, never
printed) throws, and for `ep-withered-wildflower` returns. Record the result as pass/fail per file,
endpoint names only.

## Staging checks

This slice changes local scripts only. Nothing deploys to a Worker and nothing a shop user can see
changes, so there is no staging check by a person.

### SC-1: Staging and the live sites are unaffected

- **Covers:** #1825
- **Prerequisites:** none.
- **Automated tests:** `tests/protected-hosts.test.ts`, `tests/db-target-guard.test.ts`

1. Open https://aheed-staging.merqify.com/api/health.
   *Expected:* `"status":"ok"` and the commit of the `staging` merge that carries this slice.
