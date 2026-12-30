# Persisted Workers Logs, proven and complete (requirements / acceptance criteria)

Closes `#246` (Phase 0 slice 2, umbrella `#1931`; `#437` depends on it). It completes what P7d
(`#218`) configured but could not prove. Persisted logs are shown to arrive and be readable
through a committed, read-only script. `#236`'s concurrent add-to-basket failures are re-run with
server-side records and attributed. Every Worker config keeps persisted logs, and a test makes CI
fail if one stops. `plan.md` has the reasoning and the measurements taken at Propose.

**Terms used below.**
- **The token** is `CLOUDFLARE_OBSERVABILITY_TOKEN`, a read-only Cloudflare account API token held
  only in `secrets/merqify-staging.vars` and `secrets/merqify-production.vars`.
- **The account** is `CLOUDFLARE_ACCOUNT_ID` from the same file.
- **The query API** is `POST https://api.cloudflare.com/client/v4/accounts/<account>/workers/observability/telemetry/query`.
- **The settings API** is `GET https://api.cloudflare.com/client/v4/accounts/<account>/workers/scripts/<name>/script-settings`.
- **The three staging hosts** are `aheed-staging.merqify.com`, `srimart-staging.merqify.com` and
  `staging.aheedfoodcentre.co.uk`.

**When each requirement is checked:**
- R1–R13, R15–R17 and R19–R23 are checked at Gate 3, before the `staging` merge.
- R9, R14 and R15 run against **staging as it is already deployed**: the app Workers there keep
  logs today, so nothing waits on this slice's deploy.
- **R18 is checked after `deploy-staging` has run for this slice's merge commit.** It is a Ship
  step, recorded on `#246`, and is not a Gate 3 failure if Validate runs first. That deferral
  repeats P7d's, which left a question open for four months. To stop that recurring, R18's result
  must be posted before the board item moves past `In Review`.

## A. `scripts/query-worker-logs.ts`

R1. `npx tsx scripts/query-worker-logs.ts --help` exits 0 and prints usage naming the three modes
    (`query`, `probe`, `settings`) and the flags each mode accepts.

R2. The script reads the token and the account **only** from the file given by `--env-file` (both
    `KEY=value` and `KEY="value"` forms). It never reads `process.env`. If `--env-file` is missing,
    the file does not exist, or either key is absent or empty, it exits **2**. Its message names
    the missing key or file, and **no network call is made**: no `curl` process is started.

R3. Every Cloudflare API call runs as a `curl` child process, never Node `fetch`.
    - The `Authorization` header is passed on `curl`'s **stdin** as a config file (`-K -`), so the
      token never appears in the child's argument list.
    - A transport failure (`curl` exits non-zero, or returns an empty body) is retried up to **3
      attempts in total**, with at least 2 s between attempts.
    - An HTTP response whose JSON has `success: false` is **not** retried. The script prints the
      Cloudflare `errors[].message` values and exits **1**.
    - If all 3 attempts fail, it exits **1**, naming the last `curl` exit code.

R4. The token's value never appears in the script's stdout or stderr, on any path: success, API
    error, transport failure, or bad arguments.

R5. **Query mode:** `--service <name> --since <duration>` (durations like `15m`, `2h`; default
    `15m`), with optional `--contains <text>` and `--limit <n>` (default 100).
    - It queries the query API for events whose `$metadata.service` equals `<name>` within
      `[now − since, now]`.
    - It prints one line per event: ISO-8601 timestamp, service, outcome, HTTP status (or `-`) and
      request URL (or `-`).
    - With `--contains`, it prints only the events whose request URL contains `<text>`.
    - It ends with a line `events: <n>`. When the API returned exactly `<limit>` events, it also
      prints a line starting `TRUNCATED:`, saying that the result hit the limit and more events
      may exist.
    - It exits 0 when the API call succeeded, even if there were 0 events.

R6. **Probe mode:** `--probe <url> --service <name>`, with optional `--timeout <seconds>` (default
    180).
    - It sends one GET to `<url>` with a query parameter `logprobe=<random marker>` appended,
      joined with `?` or `&` as the URL requires. The marker is at least 12 random characters,
      printed before polling starts. The GET uses the R3 transport and retry rules.
    - It then runs query mode's search for that marker every 15 s until the deadline.
    - If the marker is found, it exits 0 and prints the matching event's line (R5 format) and the
      seconds between the request and the match.
    - Otherwise it exits 1 with `not found after <n>s`.
    - If the GET itself fails at transport level after R3's retries, it exits 1 and says the probe
      request was never delivered. That is a different message from `not found`.

R7. **Settings mode:** `--settings <name> [<name>…]`.
    - For each Worker it calls the settings API and prints the name, `observability.enabled`,
      `logs.enabled`, `logs.persist` and `head_sampling_rate`. A Worker whose `observability` is
      `null` or absent prints `observability: none`.
    - It exits 0 only if **every** named Worker has `observability.enabled`, `logs.enabled` and
      `logs.persist` all `true`. Otherwise it exits 1, naming each failing Worker.

R8. `tests/query-worker-logs.test.ts` exercises the script's exported pure functions and its
    command runner with an **injected fake `curl` runner**, making no network calls. It covers:
    - argument parsing for each mode, and exit 2 for an unknown mode;
    - R2's missing-credential cases, asserting the runner was never called;
    - the query API request body for R5;
    - R3's retry rules: 2 transport failures then success gives 3 calls and exit 0; 3 transport
      failures gives exit 1; `success: false` gives 1 call and exit 1;
    - R3's token-on-stdin rule: the fake runner's recorded argv does not contain the token;
    - R4: across every one of these cases, captured stdout and stderr do not contain the fake
      token's value;
    - R5's `TRUNCATED:` line and R7's exit codes, including `observability: none`.

R9. **End-to-end proof, recorded.**
    - `npx tsx scripts/query-worker-logs.ts --env-file secrets/merqify-staging.vars --probe https://aheed-staging.merqify.com/api/health --service aheed-store-staging`
      exits 0.
    - The same with `--probe https://staging.aheedfoodcentre.co.uk/api/health --service afc-store-staging`
      exits 0.
    - Both results (date, marker, seconds to match) are recorded in
      `docs/developer-portal/nfr-baseline.md` → Observability (R20).

## B. `scripts/cart-burst.ts` and the `#236` attribution

R10. `scripts/cart-burst.ts` takes `--env-file`, `--base-url`, `--product-path`, `--product-id`
     and `--action-id`, with optional `--runs` (default 3) and `--concurrency` (default 20).
     - If the `--base-url` host is not one of the three staging hosts, it exits **2** before
       sending any request. This includes any production host.
     - Otherwise it runs in this order:
       1. **Control:** 20 sequential GETs to `<base-url>/api/health`, each tagged with a unique
          query parameter `burst=<run-marker>-control-<i>`.
       2. **Cookie:** one sequential `addToCart` POST, to obtain a guest cart cookie. It is tried
          up to 3 times. If no `Set-Cookie` guest token comes back, the script exits 1 before any
          burst, printing the last status or error.
       3. **Bursts:** `--runs` bursts. Each burst sends `--concurrency` simultaneous `addToCart`
          POSTs, carrying that cookie, using Node `fetch`. Each POST goes to
          `<base-url><product-path>?burst=<run-marker>-r<run>-<i>` with header
          `Next-Action: <action-id>` and body `["<product-id>",1]`.
     - For every request it records the client outcome (HTTP status, or the error's `cause.code`
       / message) and its duration in ms.

R11. After the last burst, `cart-burst.ts` waits at least 90 s. It then fetches the server-side
     events whose request URL contains `<run-marker>`, using `query-worker-logs.ts`'s exported
     query function (not a copy). It prints:
     - every request classified into exactly one of `OK`, `CLIENT_FAILED_SERVER_OK`,
       `CLIENT_FAILED_SERVER_ERROR`, `CLIENT_FAILED_NO_RECORD` or `CLIENT_OK_NO_RECORD`. A server
       record counts as an error when its outcome is not `ok` or its HTTP status is ≥ 500.
     - per run: attempts, client failures, the count in each class, and the p50 and maximum
       duration of client successes;
     - **control failure rate:** failed control GETs / 20;
     - **log completeness:** client successes with a server record / client successes;
     - a `TRUNCATED:` line if the log fetch hit its limit, in which case completeness is reported
       as unreliable.

R12. `tests/cart-burst.test.ts` covers, with no network:
     - host refusal: a production host such as `www.aheedfoodcentre.co.uk` exits 2 with zero
       requests made, and each of the three staging hosts is accepted;
     - the classifier, with one fixture per class;
     - completeness and control-rate arithmetic, including 0 successes (reported as `n/a`, not a
       division by zero).

R13. `cart-burst.ts` and `query-worker-logs.ts` write nothing anywhere other than the requests
     described in R6 and R10. No file is written, and no database or Cloudflare setting changes.
     The only state they create is the guest cart on the chosen staging host, which the
     guest-cart reaper removes.

R14. `docs/developer-portal/nfr-baseline.md` → `## #236 — the cart-mutation ceiling` gains a dated
     subsection, `### Re-run with server-side records (<YYYY-MM-DD>, #246)`, containing:
     - the staging host and the deployed commit from `/api/health`, and the command used (with
       the action id and product id);
     - the control failure rate;
     - a per-run table (attempts, client failures, the count in each R11 class, success p50 and
       max);
     - log completeness;
     - **one attribution sentence** that either names the cause class the failures fall into, or
       says "not attributable" and gives the reason (for example completeness below 100%, or no
       failures reproduced in any run);
     - the recommended next step.

     The existing `### What is and is not attributed` text stays, with one added line pointing to
     the new subsection as superseding its "Not attributed" paragraph.

R15. A comment on `#236` summarises R14 (control rate, per-run classes, completeness, the
     attribution sentence) and links to the section. `#236` stays **open**. This slice's PR body
     has no closing keyword for `#236`.

## C. Persisted logs on every Worker config

R16. `workers/scheduler/wrangler.toml`, `workers/inbound-email/wrangler.toml` and
     `kms/site-internal/wrangler.toml` each gain a top-level `[observability]` block with
     `enabled = true` and `head_sampling_rate = 1`, preceded by a comment that cites `#246`.
     `git diff origin/staging -- wrangler.toml workers/mail-relay/wrangler.toml` is empty.

R17. `tests/worker-observability.test.ts` checks every Worker config.
     - It lists every tracked `wrangler.toml` with `git ls-files`, excluding `node_modules/`, and
       asserts at least 5 are found.
     - For each file it collects the top level and every environment declared by an `[env.<name>]`
       header, and resolves each through wrangler's `unstable_readConfig`.
     - For each, it asserts:
       - `observability.enabled === true`;
       - `observability.logs?.enabled !== false` and `observability.logs?.persist !== false`;
       - any `head_sampling_rate` that is set, at the top level or under `logs`, is > 0.
     - It has no allowlist or skip list.
     - Deleting the `[observability]` block from any one of the five files makes it fail, naming
       that file and environment.

R18. **(Ship step, after `deploy-staging` for the merge commit.)**
     - `npx tsx scripts/query-worker-logs.ts --env-file secrets/merqify-staging.vars --settings aheed-scheduler-staging afc-scheduler-staging aheed-inbound-email-staging afc-inbound-email-staging aheed-kms-internal`
       exits 0.
     - `npx tsx scripts/query-worker-logs.ts --env-file secrets/merqify-staging.vars --service aheed-scheduler-staging --since 30m`
       prints `events: <n>` with n ≥ 1. The `*/4` warm-up cron guarantees ticks in any 30 minutes.
     - Both outputs are posted on `#246`.

## D. Documentation

R19. `docs/developer-portal/env-setup.md` gains a `### Workers Logs read token (#246)` subsection.
     It states:
     - the token's name and its exact two permissions (Account · Workers Observability · Read,
       Account · Workers Scripts · Read);
     - the account it is scoped to;
     - the two files it lives in;
     - that it is never a Worker secret, never in a GitHub environment, never in `.env` or
       `.dev.vars`;
     - that the deploy token must not be widened instead.

     `secrets/example.vars` gains the line `CLOUDFLARE_OBSERVABILITY_TOKEN=` with no value.

R20. `docs/developer-portal/nfr-baseline.md` → `## Observability` keeps its history but now states,
     as current fact, with dates:
     - persisted logs were proven on both staging app Workers (R9's results);
     - which Workers keep logs and how R17 enforces it;
     - the cause of `wrangler tail`'s `fetch failed` (Node `fetch` to `api.cloudflare.com` reset
       from the dev machine, while `curl` gets through);
     - that `scripts/query-worker-logs.ts` is the route to use.

     The sentence "No live request event is captured in this document" no longer appears
     unqualified.

R21. `docs/developer-portal/local-dev-playbook.md` gains an entry for the symptom: `wrangler` or
     Node `fetch` to Cloudflare fails with `fetch failed` / `ECONNRESET` while `curl` succeeds. It
     says this is a client-side connection reset, not a Cloudflare outage, and gives the
     workaround (`scripts/query-worker-logs.ts`, or `curl` with retries).

R22. `CHANGELOG.md` updated (Gate 4).

R23. `npm run lint`, `npm run typecheck`, `npm run format:check`, `npx vitest run --maxWorkers=4`,
     `npm run kms:validate` and `npm run kms:coverage` all pass. `npm run kms:assemble:internal`
     followed by a Next build in `kms/site-internal` succeeds (docs were edited).
