---
id: 2027-01-02-neon-usage-report
title: "Daily Neon usage report (plan)"
audience: [dev]
type: spec
status: draft
version: "1.0.0"
updated: 2027-01-02
visibility: internal
summary: The owner's machine reads each Neon project's compute once a day and sends the figures to the platform, where Platform admin → Costs shows daily usage, trends and waste flags, so the owner can see whether the bill is falling.
tags: [neon, cost, operations, monitoring]
related: [sdd-operator-runbook, env-setup]
---

# Daily Neon usage report (plan)

**Goal:** make the Neon bill visible day by day, per project, so the owner can tell whether `#1969`
(edge cache for cookie-less pages) brought the roughly $1 a day of bot-driven compute down, and
which project is still costing money. Issue `#1975`. The owner approved the proposal on 2 Jan 2027.

**Why a local script, not CI or a Worker.** The Neon API keys are project-scoped, and the
production ones are **owner-only** (`env-setup.md`, "Neon API keys"). They never go into a GitHub
environment, a Worker secret, `.env` or `.dev.vars`, and no script the assistant runs reads them.
So the report runs on the owner's machine from a Windows scheduled task, as the owner's user. The
assistant runs it only against the staging keys, and reads the CSV and report it writes.

**What Neon gives us.** `GET /projects/{id}` returns, for the current billing period (which starts on
the 1st of each month), `compute_time_seconds` (CU-seconds: compute size × time awake) and
`active_time_seconds` (wall time awake). These are cumulative totals, not daily figures. On
2 Jan 2027 the two staging projects read 2983 CU-s over 11 684 s awake, which is 0.25 CU × time
awake, so `compute_time_seconds / 3600 × $0.106` (the Launch plan rate) is the compute bill.
`GET /projects/{id}/endpoints` gives each endpoint's autoscaling range and suspend timeout. Both
staging endpoints were set to **0.25–8 CU**, so a burst of bot traffic can run at 32 times the
minimum's price.

**Owner decision, 2 Jan 2027: "the report should be available on platform admin."** A page on the
live site can't hold the Neon keys (above), so the split is:
- **Collect locally.** The owner's scheduled task reads Neon with the keys on the owner's machine.
- **Send only numbers.** It sends the figures to `POST /api/platform/neon-usage` on the platform cell,
  guarded by its own narrow token, `NEON_USAGE_INGEST_TOKEN`. That token can only add usage rows, so
  even if it leaks, it gives no reach into Neon or the shop's data.
- **Show in platform admin.** `/staff/platform/costs` already has a "usage-based" running-costs
  group and today's AI usage, so the report becomes a section there.

Rejected alternatives:
- **A Neon key in the Worker.** It breaks the owner's key rule, and Neon keys aren't read-only: a
  project key can delete that project.
- **Writing to Workers KV with the production Cloudflare token.** It would put a deploy-capable
  token in an unattended task, and keep domain data outside Postgres (ADR-004).
- **The collector writing to the database directly.** It would put the production `DIRECT_URL` in
  an unattended task.

**Scope (this slice):**
- `scripts/neon-usage-report.ts`, run with `npx tsx` from a Windows scheduled task. It reads each
  configured project, pushes the snapshots, and keeps a local CSV backup.
- The `NeonUsageSnapshot` table (add-only migration), the ingest route, and a repository and
  service following the repo's layering.
- `lib/neon-usage.ts`: the pure figures and flags, used by the page.
- **Daily figures come from the difference between snapshots**, because Neon's are cumulative. A
  new billing period (`consumption_period_start` changes) restarts the count.
- **Projects come from the key files.** Each `NEON_API_KEY_<NAME>` needs its project id beside it
  as `NEON_PROJECT_ID_<NAME>`. The two staging ids are built in, as in
  `neon-restore-rehearsal.ts`. The production file is read only with `--include-production`, which
  only the owner's scheduled task passes.
- **GET only.** An allowlist of requests, as in `neon-restore-rehearsal.ts`. It reuses
  `scripts/lib/curl-json.ts`, because Node's own fetch gets connection resets on the owner's
  machine (wrangler can't reach Cloudflare's API there, but curl can), and `scripts/lib/env-file.ts`.
- **The operator runbook** gets a section with the one-off owner setup: the ops checkout, the
  project ids, the `schtasks` command, how to read the report, and what each flag means.

**Deliberately excluded:**
- **Changing any Neon setting.** The report recommends; the owner changes max CU in the console.
- **Storage, data-transfer and written-data charges.** They are small next to compute, and the
  report says they are not included.
- **Cloudflare request counts and bot-versus-human traffic.** They would explain *why* a database
  woke, but need production Cloudflare tokens, which are also used from the owner's terminal only.
  That is a follow-up, filed at Build notes if still wanted.
- **Org-wide billing.** Neon's consumption API needs an org key, which the owner revoked on 29 Dec
  and does not want back.
- **Projects the owner has no key for** (image hub, UK location reference database, dev). The
  report lists only what it can read, and the runbook says how to add a project.

**Open items carried forward:**
- The owner creates a key for each extra project they want tracked, and adds the production
  project ids (not secret) to `secrets/neon-production.vars`.
- The owner runs the one-off `schtasks` setup.
- **Production ingest token (owner):** generate it, `wrangler secret put NEON_USAGE_INGEST_TOKEN
  --env production` (or in the dashboard), and add it to `secrets/merqify-production.vars`. The
  staging token is set by the assistant at Validate, with the staging deploy token.
- **Production reach** happens at the next `staging → main` promotion (the migration and route), and
  gate 5 applies. Until then, the page shows staging's data on staging only.
