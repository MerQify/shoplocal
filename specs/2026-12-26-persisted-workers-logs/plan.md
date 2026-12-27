---
id: persisted-workers-logs-plan
title: "Persisted Workers Logs, proven and complete (plan)"
audience: [dev]
type: spec
status: draft
version: "1.0.0"
updated: 2026-12-26
visibility: internal
summary: Proves persisted Workers Logs arrive and can be read back, re-runs #236's concurrent add-to-basket test with server-side records, and turns on persisted logs for every Worker config with a CI guard.
tags: [observability, workers-logs, safety-net, phase-0]
related: [nfr-baseline, env-setup, local-dev-playbook]
---

# Persisted Workers Logs, proven and complete (plan)

Issue `#246`, the second slice of Phase 0 (`#1931`). It must land before `#437` (critical alerting),
because alerting on logs that are not kept, or cannot be read, is not alerting. The scope and the
credential were approved by the owner on 26 Dec 2026 (`#246` comments `8100167670` and
`8100391484`).

**Goal:** turn "persisted logs are switched on" (a setting) into "persisted logs are recorded and
readable on every Worker, and CI fails if a Worker config loses them" (a checked fact). Use that
to settle the question P7d (`#218`) left open in `#236`: do concurrent add-to-basket failures start
in the Worker or on the client?

## What was already true on 26 Dec (measured at Propose)

- `[observability]` in the root `wrangler.toml` carries into every `[env.*]`: wrangler's config
  reader marks it `inheritable`, and `unstable_readConfig` resolves it per environment. All four
  app Workers (`aheed-store-staging`, `afc-store-staging`, `aheed-store-production`,
  `afc-store-production`) report `logs.persist: true` and `head_sampling_rate: 1` through the
  script-settings API.
- **No scheduler Worker keeps logs.** `aheed-scheduler-*` and `afc-scheduler-*` report
  `observability: null`. `workers/scheduler/wrangler.toml`, `workers/inbound-email/wrangler.toml`
  and `kms/site-internal/wrangler.toml` have no `[observability]` block.
  `workers/mail-relay/wrangler.toml` has one (`enabled = true`). The scheduler gap is the one that
  matters for `#437`, whose alert cron runs on the scheduler.
- **Why `wrangler tail` has failed since August:** from the dev machine, Node's `fetch` to
  `api.cloudflare.com` is reset (`ECONNRESET`), so every wrangler command that calls the API
  fails with `fetch failed`. `curl` gets through, with occasional resets (`curl: (35)`). The reset
  also hits ordinary requests to the staging site: 1 of 3 Node `fetch` calls to
  `aheed-staging.merqify.com/api/health` was reset at Propose.
- The deploy token `CLOUDFLARE_API_TOKEN` can read script settings but gets `Forbidden` on the
  telemetry query API. The owner created a separate read-only token, `CLOUDFLARE_OBSERVABILITY_TOKEN`
  (Workers Observability: Read, Workers Scripts: Read, MerQify account `3ce00b…`), held only in
  `secrets/merqify-staging.vars` and `secrets/merqify-production.vars`.
- With it, a request to `https://aheed-staging.merqify.com/api/health?probe=propose246-1798310150`
  was found through `POST /accounts/{id}/workers/observability/telemetry/query` about 75 s later.
  That was a one-off check by hand; this slice makes it repeatable and records it.

## Scope (this slice)

1. **`scripts/query-worker-logs.ts`**, a read-only command a person or a later slice runs. It has
   three modes:
   - **query:** list one Worker's persisted events in a time window, optionally only those whose
     request URL contains some text.
   - **probe:** send one request carrying a random marker, then poll until that request appears
     in persisted logs (or a timeout passes). This is the end-to-end proof, and the tool `#437`
     and `#440` reuse for evidence.
   - **settings:** read each named Worker's deployed observability settings and fail unless logs
     are enabled and kept.

   It calls Cloudflare **through `curl`**, not Node `fetch`, because of the reset above. It passes
   the token on `curl`'s stdin rather than its argument list, so the token never shows in a
   process listing, and it retries transport failures. It reads its two credentials **only** from
   the env file named by `--env-file`, never from the process environment. That rules out the
   inherited-variable trap `CLAUDE.md` records for `DIRECT_URL`.
2. **`scripts/cart-burst.ts`**, which re-runs `#236`'s pattern C (20 simultaneous `addToCart`
   Server Action POSTs sharing one guest cart) with every request tagged, then joins each
   request's client outcome to its server-side record. Two things were added because of what
   Propose found:
   - **A control phase:** sequential health requests from the same machine, which measure how
     often this machine's connection is reset on its own.
   - **Log completeness:** how many client *successes* have a server record. If successes are
     missing from the log, "no server record" cannot be read as "never reached the Worker".

   It refuses any host that is not one of the three staging hosts, because it writes to a cart.
3. **The attribution, written down.** A new dated subsection under `#236` in
   `docs/developer-portal/nfr-baseline.md`, and a comment on `#236`. `#236` is **not** closed by
   this slice. The owner decides that from the evidence.
4. **Persisted logs for every Worker config.** Add a top-level `[observability]` block
   (`enabled = true`, `head_sampling_rate = 1`) to the scheduler, inbound-email and internal-docs
   configs. Add a guard test, `tests/worker-observability.test.ts`, that finds every tracked
   `wrangler.toml` itself and checks the *resolved* settings of the top level and every
   environment through wrangler's own reader. There is no allowlist, so a new Worker is covered
   the day it is added.
5. **Docs:** the new token in `env-setup.md` and `secrets/example.vars`; the evidence and the
   `wrangler tail` cause in `nfr-baseline.md` → Observability; the reset symptom and its
   workaround in `local-dev-playbook.md`.

## Why these choices

- **`unstable_readConfig` over text matching** in the guard test: inheritance is wrangler's rule,
  so asking wrangler is the only check that cannot drift from it. A regex looking for
  `[observability]` would pass a file whose `[env.production.observability]` turns logging off.
  The function is marked unstable. If a wrangler upgrade removes it, the test fails loudly rather
  than passing quietly, which is the safe direction.
- **The kms internal-docs Worker is included.** It sits behind Cloudflare Access, and a failure
  there is as invisible as anywhere else. Leaving it out would need an allowlist entry in the
  guard test, and the guard is valuable precisely because it has none.
- **The burst script is committed, not run ad hoc.** August's pattern C left only numbers, so it
  could not be re-run like for like. `#440`'s journeys may also want the tagging and join code.
- **A tri-state attribution, not yes/no.** A client failure with no server record is consistent
  with a client or network cause *only if* the log is complete for successes. The script measures
  that rather than assuming it.

## Deliberately excluded

- **Alerting** (`#437`), traces (`traces.enabled` stays `false`), and any CI use of the new token.
  By the owner's choice it is local-only and in no GitHub environment.
- **Any change to the app Workers' observability**, including the pre-launch `head_sampling_rate`
  reduction the root `wrangler.toml` comment asks for. AFC production now trades, so the quota
  question is real, but it is a cost decision for the owner (see Open items).
- **A burst against production.** The script refuses it by design.
- **The browser half of `#236`** (`useTransition`, `revalidateCartSurfaces()`, the RSC refetch, the
  "This page couldn't load" render symptom). This slice attributes the *server mutation* path
  only, as the issue asks.
- **`afc-mail-relay`'s deployed settings.** It runs in the Aheed Food Centre Cloudflare account,
  which the new token does not cover. Its config is still checked by the guard test.
- **Automatic discovery of the `addToCart` action id.** The id changes every build. The script
  takes it as a flag, and `nfr-baseline.md` already says how to recover it from the client bundle.
- **Fixing whatever the attribution finds.** A Worker-side cause becomes its own `/propose`.

## Open items carried forward

- **Production settings check** after promotion: the four production Workers whose config this
  slice changes (`aheed-scheduler-production`, `afc-scheduler-production`, `aheed-inbound-email`,
  `afc-inbound-email`) only pick up the block at the production deploy. This goes in the
  post-promotion sanity guide on `#246`, as a step for whoever promotes.
- **Workers Logs quota at 100% sampling** on AFC production, raised to the owner, not decided here.
- **Machine-level connection resets** to Cloudflare from the dev machine. They are recorded and
  worked around, not diagnosed. They could equally be a local network, ISP or IPv6 issue.
