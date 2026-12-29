# Rollback and Neon restore, rehearsed and timed on staging (build notes)

Written at the end of Build, **before** the Clear. This is the one artifact the Clear bets on:
the validating context is fresh and has only the spec, the artifact, and this file.

No front-matter. Like `requirements.md` and `validation.md`, this file belongs to the slice, is
not a KMS artifact, and gets no `ARTIFACT_INDEX.md` entry.

**Where it is:**
- **Worktree:** `E:\GitRepositories\shoplocal-wt-440`. This is #440's worktree, reused.
- **Branch:** `feature/438-rollback-rehearsal`. It was branched from `docs/440-document`, so it
  also carries #440's two Document commits, `fda762c7` and `ed8c5ecc`, which are meant to ride
  this PR.
- **Not pushed** at the time of writing.

**Commits:**
- `0e36e63b` Sofia: the spec
- `36c4d99f` Bao: the scripts and tests
- `26936d81` Bao: the docs
- then the build-notes commit

## What changed and why

- **`scripts/lib/curl-json.ts` (new)** is the shared JSON-over-`curl` helper for the two new
  scripts.
  - The token goes to `curl` on stdin (`-K -`).
  - The HTTP status comes from `-i` header parsing, which also skips interim `100 Continue`
    blocks.
  - Transport failures are retried: `MAX_ATTEMPTS = 4`, meaning 1 attempt plus 3 retries.
  - A POST uses `retry: "before-send"`, which retries only on curl exit codes 6, 7 and 35, where
    the request never left.
  - `scripts/query-worker-logs.ts` is untouched, as R4 says.
- **`scripts/worker-rollback.ts` (new)** has three modes: `--status`, `--rollback` and
  `--forward <id>`.
  - `WORKERS` is a frozen table of the four app Workers, each with its vars file and health URL.
  - Credentials come only from the paired vars file, through `parseEnvFile`.
  - The target is the previous **deployment's** version, chosen by `chooseRollbackTarget`.
  - There is one POST per write, sent to `/deployments?force=true` with a `workers/message`
    annotation.
  - After a transport failure on that POST, the script re-reads the deployments to see whether it
    landed, instead of re-POSTing.
  - It polls health every 10 s for up to 15 min, requiring both `commit` and `db.ok`.
- **`scripts/neon-restore-rehearsal.ts` (new)** works on fixed `TARGETS`, two staging projects.
  - Requests go through `neon()`, which refuses anything outside `ALLOWED_REQUESTS` before calling
    `curl`.
  - A production-host guard (`productionHostsUnder(process.cwd())`) and an endpoint-membership
    guard run before any branch is created.
  - The branch is made at T = the newest `Session.createdAt` minus 60 s, with one `read_only`
    endpoint. The script waits for its operations, then reads the branch through
    `connection_uri`.
  - The delete happens in `finally`, for the branch id this run created only.
  - Database access goes through an injected `Db` with reads only. The real one is Prisma plus
    `PrismaNeon`, loaded lazily.
  - All error text passes through `redact()`.
- **`tests/worker-rollback.test.ts` and `tests/neon-restore-rehearsal.test.ts` (new)** hold 42
  tests, all with a routing fake `curl` runner and no network calls. Together with the existing
  `query-worker-logs` tests, the three files run 62 tests and all pass.
- **The docs:** `operator-runbook.md` gets the section "Rollback and restore (#438)", and
  `env-setup.md` gets "Neon API keys (#438)".

**The rehearsal ran on 29 Dec, about 14:17–14:25 UTC.** All numbers are in the runbook section.
- **Rollback, total:** `aheed-store-staging` 29.1 s, `afc-store-staging` 17.1 s.
- **Forward again:** 15.8 s and 16.0 s.
- **Neon branch, total:** shoplocal 7.4 s, afc 18.9 s.
- **Starting versions, which are where both Workers were returned:**
  - `aheed-store-staging`: `08f3b360-6a62-4651-bc1a-7a194242fc1c` (#782, `33030b3`)
  - `afc-store-staging`: `794ca991-b749-498f-9b23-d87b0789f2cb` (#587, `33030b3`)

## Decisions taken during the build

- **The scripts read `secrets/*.vars` relative to the working directory, like the other ops
  scripts.** A worktree has no `secrets/`, so the rehearsal ran from the main checkout:
  `cd E:\GitRepositories\shoplocal && npx tsx ../shoplocal-wt-440/scripts/<script>.ts …`.
  Validation must do the same.
- **`force=true` on the deployments POST.** Cloudflare refuses a rollback across a secret change
  without it, and an incident rollback must not stall on that. `--status` shows the secret names
  beforehand.
- **`-i` instead of `-w '%{http_code}'`.** `-w` fails with `curl: (43)` under Git Bash, the
  existing `CLAUDE.md` trap. Every call failed with 43 until this changed.
- **POSTs retry only on 6, 7 and 35.** The first ShopLocal Neon run hit a TLS reset (35) on the
  branch POST and stopped safely: nothing was created, and the lookup by name found nothing. A
  reset during the handshake means the request never left, so retrying it is safe.
- **`--forward` checks the newest 100 versions** (`versions?per_page=100`). A forward target is a
  version recorded minutes earlier. Older versions exist, 782 of them on aheed-store-staging.
- **The plan's guess that `wrangler secret put` creates its own deployment was wrong.** Each
  release made exactly one deployment. The plan flags the guess as unconfirmed, and the runbook
  records what was actually seen.

## Deviations from the spec

- **A stricter proof than R11.** The branch must **also** contain at least one `Session` row at or
  before T (`countSessionsAtOrBefore`). Without that check, an empty branch would pass both of
  R11's conditions. This only adds a check, and R11's two conditions are unchanged. It's tested
  ("fails on an empty branch"), and the live runs found 84 and 50 such rows.
- **An extra rehearsal step beyond R15.** No migration separates `694ee1f` from `33030b3`, so the
  R15 rollback didn't really put old code on a newer schema, which is what R17 asks about. To test
  it, `aheed-store-staging` was also switched with `--forward` to `570be8a3` (`2defae5`, the last
  release before the add-only `20261225120000_multi_theme_storefronts` migration):
  - its health, `db.ok` and reference database were fine
  - both shops' home pages returned `HTTP 200`
  - it was then returned to `08f3b360`

  The runbook records this as a separate row.
- **`MAX_ATTEMPTS = 4`** (one try plus three retries). This reads R4's "retries up to 3 times"
  literally. An earlier draft had 3 attempts in total.

## Known-shaky areas

- **R16's "no `rehearsal-438-` branch left"** was confirmed by each run's delete-then-list step,
  and for shoplocal by a separate branch listing after the failed run. **Re-list both projects at
  validation** (validation.md R16).
- **R15's after-state** was true at about 14:25 UTC on 29 Dec. A later staging deploy would
  legitimately change the current version. Compare against `origin/staging`'s head, not the
  recorded ids, if a deploy has happened since.
- **Not tested:** whether a secret whose value changed between two versions comes back at its old
  value after a rollback. The runbook says so, and the follow-up is tracked in `#1950`.
- **The runbook's failed-migration paragraph is documentation, not rehearsal.** In particular, it
  deliberately does not claim Prisma wraps each migration in a transaction, because that wasn't
  verified.
- **The production commands in the runbook were never run.** They are owner-only, and the
  production vars files weren't opened.
- **Network flakiness:** this machine resets about 40% of TLS connections to Cloudflare and Neon.
  A transport failure during validation is most likely that, not the code. Re-run before
  concluding anything.
- **The org-wide Neon key that was briefly in `secrets/neon-api.vars` is in this session's
  transcript.** The owner was told to revoke it. The project-scoped keys replaced it, and that
  file is deleted.

## Staging checks

See `validation.md` → "Staging checks" (SC-1). It's for anyone checking staging after this ships,
and needs only a browser.
