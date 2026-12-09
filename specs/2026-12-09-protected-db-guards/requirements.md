# Write guards protect the live databases, not the retired ones (requirements)

Issue #1825. Narrative and exclusions: `plan.md`.

**The protected list**

R1. `scripts/lib/protected-hosts.ts` exports one list of protected env files containing exactly
    `secrets/merqify-staging.vars`, `secrets/merqify-production.vars`, `secrets/afc-staging.vars`,
    `secrets/afc-production.vars`, `secrets/staging.vars` and `secrets/production.vars`.
R2. The keys read from each protected file are `DATABASE_URL`, `DIRECT_URL`, `AFC_DATABASE_URL`
    and `AFC_DIRECT_URL`.
R3. `assertNotDeployedDatabase` throws for a connection string whose host (pooled or direct form)
    is named by any of those keys in any of those files. A unit test covers each of the four live
    files, including one AFC file under the `AFC_*` keys.
R4. `assertNotDeployedDatabase` still allows a host named in none of them, still skips a missing
    file, and still throws when none of the files can be read.

**One way in for `checkDestructiveTarget` callers**

R5. `scripts/lib/protected-hosts.ts` exports a function returning the `{ label, url }[]` list that
    `checkDestructiveTarget` accepts, with one entry per protected key found, built only from the
    R1/R2 list. It throws when no protected file can be read.
R6. Every `.ts` file under `scripts/` and `specs/` that calls `checkDestructiveTarget` obtains its
    forbidden list from the R5 function. A test fails if any such file contains a literal
    `secrets/<name>.vars` path.
R7. `scripts/verify-unit-price-sort.ts` has no protected-host list of its own; it uses
    `protected-hosts.ts`.

**Dev-only scripts and the storage verifier**

R8. `scripts/verify-crawlability.ts` and `scripts/verify-delivery-areas.ts` no longer contain a
    hard-coded Neon endpoint; each refuses a protected host through `assertNotDeployedDatabase`
    before connecting.
R9. `scripts/verify-storage-credentials.ts`'s staging and production targets read
    `secrets/merqify-staging.vars` and `secrets/merqify-production.vars`, with Worker names
    `aheed-store-staging` and `aheed-store-production`.

**Hygiene**

R10. No comment in a changed file still says the protected hosts are "staging.vars and
     production.vars" only. `scripts/migrate-to-new-neon.ts`'s header says its target guard now
     refuses the live Merqify databases too.
R11. `npm run lint`, `npm run typecheck`, `npm run format:check` and
     `npx vitest run --maxWorkers=4` exit 0.
