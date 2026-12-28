---
id: critical-alerting-plan
title: "Critical production alerting by email (plan)"
audience: [dev]
type: spec
status: draft
version: "1.0.0"
updated: 2026-12-28
visibility: internal
summary: Phase 0 slice 2 (#437). Each scheduler Worker emails one owner address when a site stops answering, the database fails, errors spike, or checkout and payments go wrong, at most hourly per condition, with a resolved email.
tags: [observability, alerting, email, scheduler, safety-net, phase-0]
related: [nfr-baseline, env-setup, notification-matrix, operator-runbook]
---

# Critical production alerting by email (plan)

`requirements.md` holds the checkable criteria. This file holds the reasoning behind them.

**Goal:** an operator finds out about a customer-impacting failure on any production host without
looking at logs or staff pages (`#437`'s "done when"). This is slice 2 of Phase 0 (`#1931`), and it
supplies two lines of the Phase 0 gate:
- a forced error raises an alert email within 20 minutes;
- a failing health check does the same.

## Decisions already made (owner, 26 and 28 Dec 2026)

- **Channel:** email to **one owner address**, through a Cloudflare `send_email` binding.
- **Where alerts are decided:** the scheduler Worker in each cell (`workers/scheduler`, one per
  environment). The app Worker can't run on a schedule (its OpenNext entry exports only `fetch`),
  and it can't alert about itself while it is down. So the scheduler holds the binding and sends
  every email.
- **Two-level health check:** every 4 minutes, a check that never touches the database; every
  15 minutes, the real `/api/health` with the database. The owner chose this so that Neon still
  suspends outside the warm-up windows.
- **No new Cron Trigger.** Both existing triggers are reused (`*/4` and `*/15`), so the account stays
  at 12 triggers.

## Scope (this slice)

1. **`/api/health/live`** (new, `app/api/health/live/route.ts`): a public `GET` that returns
   `{ status: "ok", commit }` and imports nothing that reaches a database. It shows whether the Worker
   answers at all.
2. **Site-down check on the 4-minute tick.** `workers/scheduler/src/index.ts` already runs the
   warm-up decision on `*/4`. After that decision it also requests every URL in the new
   `ALERT_PROBE_URLS` var (10-second timeout). A host whose check fails on two ticks in a row is
   **site down**; the count is kept in KV. This runs on every tick, gated by nothing, because it
   never wakes the database.
3. **Database-backed check on the 15-minute tick, gated.** It runs only when the tick would wake the
   database anyway: when the existing job selection chose at least one job, or when `decideWarmup`
   says the database is meant to be awake. It never runs on the daily `0 3 * * *` run, which fires at
   the same minute as a 15-minute tick; two concurrent runs could send the same email twice. Inside
   the gate the scheduler:
   - **Database health:** requests `APP_BASE_URL/api/health`. If that is not 200 with `db.ok === true`,
     it waits 30 seconds and tries once more; a second failure is **database down**.
   - **App findings:** POSTs to a new token-gated route, `/api/jobs/check-alerts`, passing `since`, the
     time of the last successful check (kept in KV, at most 24 hours back). The route reads, and returns:
     - **error rate:** `ErrorEvent` rows in the last 15 minutes against
       `max(ceil(2 × 7-day average per 15 minutes), ERROR_RATE_THRESHOLD)`, using the existing
       `evaluateErrorRate` comparator (`>=`);
     - **payment refused:** `PaymentBindingRefusal` rows created since `since`;
     - **payment stuck:** `PaymentReconciliation` rows with `exhaustedAt` since `since`;
     - **webhook missed:** `PaymentReconciliation` rows whose `lastOutcome` is `CONFIRMED` and whose
       `lastAttemptAt` is since `since`. The sweep confirmed a payment that Stripe's webhook should
       have confirmed first;
     - **checkout errors:** `ErrorEvent` rows since `since` whose `path` starts with `/checkout` or
       `/api/webhooks/stripe`.
4. **Alert state and emails** live in a pure module, `workers/scheduler/src/alerts.ts`, with no KV,
   no fetch and no clock, like `select-jobs.ts`. There are two kinds of condition:
   - **State conditions** (site down per host, database down, error rate):
     - first breach: an `[ALERT]` email;
     - still breached an hour or more after the last email: a reminder;
     - first clear check after an alert: one `[RESOLVED]` email, and the state is deleted.
   - **Event conditions** (payment refused, payment stuck, webhook missed, checkout errors): an
     `[ALERT]` email with the count, then at most one email an hour per condition. There is no resolved
     email, because an event doesn't "clear". A run that the hourly limit suppresses writes a log line
     instead.

   Emails carry counts, hosts, times and a staff-page link only, never error messages or customer
   data, because an `ErrorEvent.message` can contain customer data (the same rule as #1552's
   Telegram alert). Staging subjects carry `[STAGING]`.
5. **Config:** in each scheduler environment of `workers/scheduler/wrangler.toml`:
   - an `ALERT_EMAIL` `send_email` binding with `destination_address`, so the binding physically
     cannot send to anyone else;
   - `ALERT_PROBE_URLS`;
   - `ALERT_EMAIL_FROM` (`no-reply@merqify.com`, the sender every app Worker already uses);
   - `ALERT_ENVIRONMENT`.

   All four deployed environments get it. Staging is on so that the slice can be proven before
   production.
6. **Docs:**
   - `docs/developer-portal/nfr-baseline.md`: the alert conditions, and a post-ship sanity guide;
   - `docs/developer-portal/notification-matrix.md`: rows for the new emails;
   - `docs/developer-portal/env-setup.md`: the binding, the vars, and the destination-verification
     owner step;
   - `workers/scheduler/wrangler.toml` header: it no longer has "only" the KV binding.

## Why gate the 15-minute check (the approved proposal said "every tick")

An ungated 15-minute database check wakes Neon every 15 minutes, all day. Neon then stays awake about
a third of the day with no traffic, which is the cost `#1324` removed. It would also contradict the
owner's choice that Neon keep sleeping. Gating it on "the database is being woken anyway" loses
nothing that matters:
- **Errors:** every `ErrorEvent` also writes the `error-events:last-at` KV marker, even when the
  database write fails (`instrumentation.ts`). An error therefore opens the gate within one tick.
  That includes a database outage that a shopper runs into.
- **Payments:** every payment condition comes from a checkout, and a checkout sets the sweep marker
  that opens the gate.
- **Gaps:** the `since` cursor means events that happen while the gate is closed are counted the next
  time it opens, never lost.

The one thing given up: a database that fails overnight, with no visitor and no job running, is
reported when the first visitor or job opens the gate, not at the moment it fails. Nobody is affected
before that point. The 4-minute site check still catches a dead Worker at any hour.

## Timing against the Phase 0 gate (20 minutes)

| Failure | Detected by | Worst case to email |
|---|---|---|
| Worker or host not answering | 2 failed 4-minute checks | about 8 minutes (2 ticks) plus cron delay |
| Database down, gate open | `/api/health` failing, retried after 30 s | under 15 minutes (1 tick plus 30 s) |
| Error spike | error marker opens the gate, rate over threshold | under 20 minutes (the marker lands within the 15-minute tick that counts it) |

## Deliberately excluded

- **Database saturation.** There's no metric for it without Neon's API. It belongs with Phase 4
  observability.
- **Dead-letter-queue alerts.** Phase 4 (there are no queues yet).
- **Any dashboard.** `#437` says not to build one.
- **Recording Stripe webhook signature failures.** A webhook that never takes effect surfaces as a
  reconciliation (`webhook missed`), which is the signal that matters to a shopper.
- **Changing `/api/jobs/check-error-rate` or its Telegram alert (#1552).** It keeps working as an
  optional extra, unchanged. Folding it in would touch a shipped path for no gain to this gate.
- **Tuning `ERROR_RATE_THRESHOLD`.** It stays 10 and acts as the floor. The 7-day baseline only ever
  raises the threshold above that.
- **A live database-down rehearsal.** Making a cell's database genuinely fail is out of proportion for
  this slice, and it is effectively `#438`'s rollback and restore rehearsal. Database-down detection is
  proven by unit tests of the decision. The email path it uses is proven live by the site-down and
  error-rate rehearsals.
- **Alerting on staging hosts reaching production inboxes as noise.** Staging emails go to the same
  address tagged `[STAGING]`. If they turn out to be noise, removing staging's binding is a one-line
  follow-up.

## Open items carried forward

- **The recipient address (owner).** It is committed in `workers/scheduler/wrangler.toml` as the
  binding's `destination_address`; a `send_email` restriction can't be a secret. So it must be an
  address the owner is happy to make public: the repository is visible to the organisation.
- **Destination verification (owner, in the MerQify Cloudflare account, which runs both cells'
  Workers):** the address must be a verified Email Routing destination. The existing inbound
  fallback inbox already is one.
- **After promotion:** the Phase 0 gate rows for alerting are ticked on `#1931`.
