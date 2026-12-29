# Rollback and Neon restore, rehearsed and timed on staging (requirements / acceptance criteria)

**Context:** this is the last slice of the Phase 0 safety net (`#1931`), and closes `#438`. The
owner's decisions are in `#438` comments 8185779411 and 8188063882. The slice adds two scripts:

- an app Worker rollback over Cloudflare's API
- a Neon point-in-time branch that never touches the live database

It also rehearses both on the two staging cells, times them, and writes the runbook that says when
to use each. Read `plan.md` for the starting position, including why "previous version" means the
previous **deployment's** version.

## Worker rollback script

R1. **`scripts/worker-rollback.ts` exists** and runs as
`npx tsx scripts/worker-rollback.ts --worker <name> <mode>`, where `<mode>` is one of `--status`,
`--rollback` or `--forward <version-id>`. `--help` prints usage and exits 0. An unknown mode, or a
missing `--worker`, exits non-zero.

R2. **It accepts only these four Workers, each tied to one vars file and one health URL:**

| Worker | Vars file | Health URL |
|---|---|---|
| `aheed-store-staging` | `secrets/merqify-staging.vars` | `https://aheed-staging.merqify.com/api/health` |
| `afc-store-staging` | `secrets/afc-staging.vars` | `https://staging.aheedfoodcentre.co.uk/api/health` |
| `aheed-store-production` | `secrets/merqify-production.vars` | `https://aheed.merqify.com/api/health` |
| `afc-store-production` | `secrets/afc-production.vars` | `https://www.aheedfoodcentre.co.uk/api/health` |

Any other Worker name exits non-zero **before any network call**. There is no flag or variable that
changes this table.

R3. **Credentials come from the paired vars file only.** `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID` are read from it with `scripts/lib/env-file.ts`, never from `process.env`.
The token reaches `curl` on stdin (`-K -`), and never appears in `curl`'s argument list or in any
output line. If either key is missing, the script exits non-zero before any network call.

R4. **Every Cloudflare and health request goes through a new shared helper,
`scripts/lib/curl-json.ts`.** It spawns `curl`, retries a transport failure (non-zero `curl` exit)
up to 3 times with a delay, and parses JSON. Both new scripts use it. `scripts/query-worker-logs.ts`
is unchanged.

R5. **`--status` is read-only.** It sends only GET requests, and prints:
- the current deployment's id, creation time and version id(s)
- the previous deployment's id, creation time and version id(s)
- each version's `GIT_COMMIT_SHA`, if bound
- each version's secret binding **names**, never values

R6. **`--rollback` targets the previous deployment's version.** That's the version served at 100%
by the deployment immediately before the current one, not the second-newest version.
- **It refuses and exits non-zero, with no write, if:**
  - there's no previous deployment
  - the previous deployment split traffic across more than one version
  - the target version's `GIT_COMMIT_SHA` equals the current one
- **Otherwise it makes exactly one write:** a POST creating a deployment of that version at 100%,
  with the annotation message `rollback (#438 script)`.

R7. **`--forward <version-id>` makes exactly one write:** a POST creating a deployment of the named
version at 100%, with the annotation message `forward (#438 script)`. It refuses, and exits
non-zero with no write, if that version id doesn't belong to the Worker. It checks this against
the Worker's versions list.

R8. **After the write, both modes poll the Worker's health URL** until it returns `commit` equal to
the target version's `GIT_COMMIT_SHA`, together with `db.ok: true`. They stop polling after
15 minutes.
- **On success:** exit 0, and print the wall-clock time from script start to the write response,
  and from the write response to the first matching health response.
- **On timeout:** exit non-zero, with a message saying the deployment was made but health never
  confirmed it.

## Neon restore rehearsal script

R9. **`scripts/neon-restore-rehearsal.ts` exists** and runs as
`npx tsx scripts/neon-restore-rehearsal.ts --target shoplocal|afc`. `--help` prints usage and exits
0. Any other `--target` exits non-zero before any network call. **It accepts no project-id or
database-URL argument.** The two targets are written into the script:

| Target | Neon project id | Key in `secrets/neon-staging.vars` | Database URL |
|---|---|---|---|
| `shoplocal` | `bitter-rice-10528239` | `NEON_API_KEY_SHOPLOCAL_STAGING` | `DIRECT_URL` in `secrets/merqify-staging.vars` |
| `afc` | `damp-butterfly-04422747` | `NEON_API_KEY_AFC_STAGING` | `AFC_DIRECT_URL` in `secrets/afc-staging.vars` |

R10. **The script never reads `secrets/neon-production.vars`, or any `*-production.vars` file.**
It refuses to run, before any network call, in either case:
- the database URL's host isn't an endpoint of the target project, as listed by the Neon API with
  that target's key
- the host appears in any production vars file that exists locally (reusing
  `scripts/lib/protected-hosts.ts`'s host keys)

R11. **The rehearsal follows this order:**
1. Read, read-only and from the parent database, the newest `Session` row (`id`, `createdAt`).
2. Set `T` = that `createdAt` minus 60 seconds.
3. Read the project's `history_retention_seconds`. If `T` falls outside it, exit non-zero, saying
   "sign in on the staging host and re-run".
4. Create a branch named `rehearsal-438-<target>-<UTC yyyymmddThhmmss>` from the default branch
   at `parent_timestamp = T`, with one read-only endpoint.
5. Wait until the branch and endpoint are ready.
6. Query the branch read-only through a connection URI from the Neon API.
7. Pass only if **both** hold on the branch:
   - the row from step 1 is absent
   - the count of `Session` rows with `createdAt > T` is 0
8. Delete the branch.

R12. **Branch deletion always happens** once step 4 has succeeded, whether or not the proof
passes. The script deletes only the branch id that step 4 returned, in the same run. **The script
never sends a request to Neon's restore, reset or default-branch endpoints, and never writes to
the parent database.** A unit test asserts the set of method and path pairs the script can send.

R13. **No key, password or connection URI is printed.** Hosts, project ids, branch names and
timings may be. The script prints how long each step took, and exits 0 only if the proof in step 7
passed and the delete succeeded.

## Unit tests

R14. **`tests/worker-rollback.test.ts` and `tests/neon-restore-rehearsal.test.ts`** run with an
injected curl runner and make no network calls. Between them they cover:
- **refusals:** an unknown Worker or target, refused before any call; missing credentials; no
  previous deployment; a split deployment; the same commit; a foreign version id; a host not in the
  project; a production host
- **picking the version:** the previous deployment's version, not the second-newest version
- **the write:** exactly one write for `--rollback` and `--forward`
- **the branch:** the branch is deleted after a failed proof
- **requests:** the allowed method and path set from R12
- **secrets:** no token, key or password appears in any captured output line

## The rehearsal (carried out, not just described)

R15. **Both staging Workers have been rolled back and then rolled forward with the script:**
- **Before:** `--status` was recorded.
- **Rollback:** `--rollback` exited 0 with health showing the previous deployment's commit, in
  **under 15 minutes** measured from script start.
- **Forward:** `--forward <the starting version id>` exited 0.
- **After:** `--status` shows the same version serving 100% as before the rehearsal.

The results are in a table in the runbook section from R17: date, Worker, from and to commits,
the measured times, and the health result.

R16. **Each staging target has passed one `neon-restore-rehearsal.ts` run** (exit 0). The runbook
section records, for each target:
- the step timings
- the `T` that was used
- the project's history retention, as measured

**Afterwards**, the Neon API's branch list for each project contains no `rehearsal-438-` branch.

R17. **The rehearsal also records:**
- **Secrets:** whether the rolled-back version kept the same secret binding names as the version
  it replaced, comparing the two `--status` outputs.
- **Database:** whether `db.ok` stayed `true` on health while the old code ran on the current
  schema.

Both answers go in the runbook section as observed facts, not expectations.

## Documentation

R18. **`docs/developer-portal/sdd/operator-runbook.md` has a section headed
`## Rollback and restore (#438)`** containing:
1. **A decision table** with these rows:
   - a bad deploy whose schema change was add-only: roll back the application
   - a bad migration that only added: fix forward, because rolling back leaves added columns
     harmlessly unused
   - lost or corrupted data: restore from a point-in-time Neon branch, owner only
   - a config or secret mistake: fix the secret, don't roll back
2. **What a failed `prisma migrate deploy` looks like** in `deploy-staging` and
   `deploy-production`, and the fact that the Worker deploy step then doesn't run. It also covers
   how to read the failed migration's state read-only, and that resolving it is an owner step.
3. **The production procedure**, as owner-run `! npx tsx scripts/worker-rollback.ts --worker
   aheed-store-production …` and `afc-store-production …` commands, plus the Neon console steps for
   a production point-in-time branch or restore.
4. **The tables from R15, R16 and R17.**
5. **A `Last run: <date>` line.**

R19. **`docs/developer-portal/env-setup.md`** documents:
- `secrets/neon-staging.vars`: its two keys and their projects
- `secrets/neon-production.vars`: owner terminal only, and no script run by the assistant reads it
- which scripts read which file

It names no secret values.

R20. **`CHANGELOG.md` `[Unreleased]` has an entry for `#438`** (Gate 4).

R21. **`npm run lint`, `npm run typecheck`, `npx vitest run --maxWorkers=4` and
`npm run format:check` exit 0** on the branch, and the `gates` check passes on the pull request
(Gate 3).
