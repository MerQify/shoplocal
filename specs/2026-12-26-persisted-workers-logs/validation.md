# Persisted Workers Logs, proven and complete (validation)

> **Testing Strategy (Lean 80/20 Model)**
> Provide enough testing to give confidence without creating unnecessary or duplicate tests. Avoid testing the same behaviour multiple times at different levels unless doing so provides additional confidence.
>
> **The Main Principle:**
> - **Build:** Did we build the component correctly?
> - **Validate:** Does the feature work correctly in the real system?
> - **Release:** Is the complete system safe, reliable, and ready for users?

## Testing Areas

- **Unit:** `tests/query-worker-logs.test.ts` and `tests/cart-burst.test.ts`, with an injected
  fake runner and no network.
- **Integration (config contract):** `tests/worker-observability.test.ts` resolves every tracked
  `wrangler.toml` through wrangler's own config reader.
- **System / E2E:** R9's probes and R14's burst against live staging. R18 runs against staging
  after this slice deploys.
- **Performance & resilience:** R14 is a small concurrency test (3 × 20 simultaneous writes) on
  staging only. Production is refused by design (R10).
- **Security:** the token never reaches argv or output (R3, R4, R8). The token is read-only and
  local-only (R19).

**Before you start.** Work in the slice's worktree (`build-notes.md` names it).
`secrets/merqify-staging.vars` must contain `CLOUDFLARE_OBSERVABILITY_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID`; check with
`grep -c '^CLOUDFLARE_OBSERVABILITY_TOKEN=' secrets/merqify-staging.vars` → `1`. **Never print
either value.** Connections from the dev machine to Cloudflare are sometimes reset
(`curl: (35)`, `ECONNRESET`). A single transport failure in an E2E row means re-run that row once
before calling it a fail. Two in a row is a fail.

## Validation Steps

| Req | Testing Area | How to verify |
|-----|--------------|---------------|
| R1  | Unit | `npx tsx scripts/query-worker-logs.ts --help; echo "exit=$?"` → prints `query`, `probe` and `settings`, each with its flags; `exit=0`. |
| R2  | Unit | (a) `npx tsx scripts/query-worker-logs.ts --service x; echo "exit=$?"` → names `--env-file`, `exit=2`. (b) `printf 'CLOUDFLARE_ACCOUNT_ID=abc\n' > "$TEMP/no-token.vars" && npx tsx scripts/query-worker-logs.ts --env-file "$TEMP/no-token.vars" --service x; echo "exit=$?"` → names `CLOUDFLARE_OBSERVABILITY_TOKEN`, `exit=2`. (c) `CLOUDFLARE_OBSERVABILITY_TOKEN=fromenv npx tsx scripts/query-worker-logs.ts --env-file "$TEMP/no-token.vars" --service x; echo "exit=$?"` → still `exit=2`, proving `process.env` is not read. (d) Read the source: no `process.env` access for either key. The "no curl started" half is proven by R8's test. |
| R3  | Unit + review | Read `scripts/query-worker-logs.ts`: every Cloudflare call goes through one runner that spawns `curl` with `-K -` and writes `header = "Authorization: Bearer …"` to stdin. There is no `fetch(` call to `api.cloudflare.com` (`grep -n "fetch(" scripts/query-worker-logs.ts` shows none aimed at it). Retry count 3 and delay ≥ 2 s are visible as named constants. Behaviour is proven by R8. |
| R4  | Unit | Proven by R8's redaction assertions. Also run R9's two commands and R7's command with output captured, then `grep -cF "$(grep '^CLOUDFLARE_OBSERVABILITY_TOKEN=' secrets/merqify-staging.vars \| cut -d= -f2- \| tr -d '\"')" <captured-file>` → `0`. Run the grep without echoing the token itself. |
| R5  | E2E | `npx tsx scripts/query-worker-logs.ts --env-file secrets/merqify-staging.vars --service aheed-store-staging --since 30m --limit 5` → up to 5 event lines in the R5 format, an `events: <n>` line, a `TRUNCATED:` line if n = 5, and exit 0. Then add `--contains logprobe=` after R9 has run → only probe events are listed. |
| R6  | E2E | Proven by R9 (found → exit 0). For the not-found path: `npx tsx scripts/query-worker-logs.ts --env-file secrets/merqify-staging.vars --probe https://aheed-staging.merqify.com/api/health --service afc-store-staging --timeout 45; echo "exit=$?"`. The wrong service means the marker can never match → `not found after 45s` (± one poll interval), `exit=1`. |
| R7  | E2E | `npx tsx scripts/query-worker-logs.ts --env-file secrets/merqify-staging.vars --settings aheed-store-staging afc-store-staging; echo "exit=$?"` → both report enabled/persist `true`, `exit=0`. Before this slice deploys, `--settings aheed-scheduler-staging` → `observability: none`, `exit=1`. If R18 has already run, use a name that does not exist (`--settings no-such-worker-246`) → the failing name is printed, `exit=1`. |
| R8  | Unit | `npx vitest run tests/query-worker-logs.test.ts` → passes. Open the file and confirm one test per bullet in R8, the fake runner is injected (no `child_process` call reaches a real `curl`), and argv and output are asserted not to contain the fake token. |
| R9  | E2E | Run both commands in R9 → each exits 0 and prints the matched event plus seconds to match. Then `grep -n "logprobe" docs/developer-portal/nfr-baseline.md` → both results recorded with date and marker. A marker from Build is acceptable; Validate's own run must also pass. |
| R10 | Unit + E2E | Host refusal is proven by R12. Read `scripts/cart-burst.ts` and confirm the order control → cookie → bursts, the URL and header shapes, Node `fetch` for the POSTs, and per-request outcome and duration recorded. The real run is R14's. |
| R11 | E2E | The output of the run recorded in R14 contains every listed item: a per-request class, per-run counts, control failure rate, log completeness, and `TRUNCATED:` when it applies. `grep -n "export" scripts/query-worker-logs.ts` shows the query function, and `cart-burst.ts` imports it rather than copying it. |
| R12 | Unit | `npx vitest run tests/cart-burst.test.ts` → passes. The file asserts zero requests for `www.aheedfoodcentre.co.uk`, accepts all three staging hosts, has one classifier fixture per class, and has a 0-successes `n/a` case. |
| R13 | Review | `grep -nE "writeFile\|appendFile\|createWriteStream\|prisma\|PUT\|DELETE\|PATCH" scripts/query-worker-logs.ts scripts/cart-burst.ts` → no matches, except `POST` to the query API and the `addToCart` POST. Confirm by reading the code. |
| R14 | E2E | Find a product id and the `addToCart` action id on aheed-staging, using `nfr-baseline.md` → `#236` for how to recover the action id. Run `npx tsx scripts/cart-burst.ts --env-file secrets/merqify-staging.vars --base-url https://aheed-staging.merqify.com --product-path <path> --product-id <id> --action-id <id>`. Then read the new subsection: it carries every R14 item, and its numbers match Build's recorded run (same order of magnitude, not identical: this is a live system). Its attribution sentence follows from its own numbers. For example, a cause class must not be named if completeness is below 100% and the failures are `CLIENT_FAILED_NO_RECORD`. |
| R15 | Review | `gh issue view 236 --json state,comments --jq '.state, .comments[-1].body'` → `OPEN`, and the last comment carries the R14 summary and a link. The PR body has no `close[sd]? #236`, `fix(e[sd])? #236` or `resolve[sd]? #236`. |
| R16 | Review | `grep -n -A2 '^\[observability\]' workers/scheduler/wrangler.toml workers/inbound-email/wrangler.toml kms/site-internal/wrangler.toml` → each shows `enabled = true` and `head_sampling_rate = 1`, with a `#246` comment above. `git diff origin/staging -- wrangler.toml workers/mail-relay/wrangler.toml` → empty. The block must sit **above** the first `[env.` / `[[` table in each file, or it would belong to that table. R17 proves this by resolution. |
| R17 | Integration | `npx vitest run tests/worker-observability.test.ts` → passes, reporting ≥ 5 files. **Mutation check:** delete the `[observability]` block from `workers/scheduler/wrangler.toml`, re-run → fails, naming that file and at least one env. Run `git checkout -- workers/scheduler/wrangler.toml` and re-run → passes. Then grep the test for `allow\|skip\|exclude` → only the `node_modules/` exclusion. |
| R18 | E2E (Ship) | After `deploy-staging` succeeds for the merge commit (`gh run list --workflow deploy-staging.yml --limit 1`), run R18's two commands → the first exits 0 and the second prints `events: <n>` with n ≥ 1. Check that `#246` has a comment carrying both outputs. **Not a Gate 3 item:** if Validate runs before the merge, mark it `DEFERRED (Ship)`, not FAIL. |
| R19 | Review | Read `docs/developer-portal/env-setup.md` → `### Workers Logs read token (#246)` carries every R19 item. `grep -n '^CLOUDFLARE_OBSERVABILITY_TOKEN=$' secrets/example.vars` → one match. |
| R20 | Review | Read `nfr-baseline.md` → `## Observability`: dated R9 evidence, the Worker coverage and R17, the `wrangler tail` cause, and the script named. `grep -n "No live request event is captured" docs/developer-portal/nfr-baseline.md` → each match is qualified as historical (for example, "until 2026-12-…"). |
| R21 | Review | `grep -n "ECONNRESET" docs/developer-portal/local-dev-playbook.md` → the entry exists, with the symptom, the "not an outage" statement and the workaround. |
| R22 | Review | `git diff origin/staging -- CHANGELOG.md` → an entry naming `#246`. |
| R23 | Unit (gates) | Each exits 0: `npm run lint`, `npm run typecheck`, `npm run format:check`, `npx vitest run --maxWorkers=4` (run alone, nothing else building), `npm run kms:validate`, `npm run kms:coverage`. Then `npm run kms:assemble:internal` and the Next build in `kms/site-internal`, as `docs/developer-portal/local-dev-playbook.md` describes, → exits 0. |

## Staging checks

This slice changes nothing a shopper or staff member can see. The checks below show the change
reached staging, and are for whoever runs the release.

### SC-1: the scheduler, inbound-email and docs Workers now keep logs

- **Covers:** #246
- **Prerequisites:** `secrets/merqify-staging.vars` containing `CLOUDFLARE_OBSERVABILITY_TOKEN` (the
  owner holds it); a terminal in the repo.
- **Automated tests:** `tests/worker-observability.test.ts`

1. Run `npx tsx scripts/query-worker-logs.ts --env-file secrets/merqify-staging.vars --settings aheed-scheduler-staging afc-scheduler-staging aheed-inbound-email-staging afc-inbound-email-staging aheed-kms-internal`.
   *Expected:* every Worker line shows `enabled true`, `persist true`, and the command exits 0. **Fail** if any line says `observability: none`.
2. Run `npx tsx scripts/query-worker-logs.ts --env-file secrets/merqify-staging.vars --service aheed-scheduler-staging --since 30m`.
   *Expected:* at least one event line (the warm-up cron runs every 4 minutes) and `events:` followed by a number of 1 or more.

### SC-2: a storefront request is findable in persisted logs

- **Covers:** #246
- **Prerequisites:** as SC-1.
- **Automated tests:** `tests/query-worker-logs.test.ts`

1. Run `npx tsx scripts/query-worker-logs.ts --env-file secrets/merqify-staging.vars --probe https://aheed-staging.merqify.com/api/health --service aheed-store-staging`.
   *Expected:* within about 3 minutes it prints the matched request and exits 0. **Fail** if it prints `not found after 180s`. If it says the probe request was never delivered, re-run once: that is this machine's connection, not the site.
