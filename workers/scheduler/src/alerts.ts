/**
 * Critical production alerting (#437, Phase 0 slice 2 of #1931): the decisions, as pure functions.
 *
 * WHY PURE. Like `select-jobs.ts`, this module imports no KV, no `fetch`, no timer and reads no clock:
 * the scheduler entry gathers the observations and the stored state, calls `decideAlerts`, and then
 * only carries out what comes back (emails to send, KV keys to write or delete, lines to log). Every
 * branch of "when does an email go out" is therefore testable with plain values.
 *
 * WHAT AN EMAIL MAY CONTAIN. Counts, a threshold, a host, ISO times, a fixed reason and one staff
 * link. Never an `ErrorEvent` message, stack or path, and never an order number, name or email
 * address: an error message can carry customer data, the same rule #1552's Telegram alert follows.
 * The observations below are shaped so that no such value can reach this module at all.
 */

/** At most one email per condition in this window, and the reminder interval for an ongoing one. */
export const ALERT_REPEAT_MS = 60 * 60 * 1000;

/** Consecutive failed 4-minute checks before a host is "site down" (R3). */
export const SITE_DOWN_AFTER_FAILURES = 2;

/** KV key prefix for one condition's stored alert. */
export const ALERT_KEY_PREFIX = "alert:";

/** KV key prefix for one host's consecutive-failure count. */
export const PROBE_FAILURES_KEY_PREFIX = "alert-probe-failures:";

/** KV key holding the time of the last successful app check: the next run's `since` (R9). */
export const ALERT_CHECK_SINCE_KEY = "alert-check:since";

export type AlertEnvironment = "production" | "staging";

export type StaffLink = "errors" | "payments" | null;

/** A condition that is either on or off, and gets a resolved email when it clears (R11). */
export interface StateObservation {
  kind: "state";
  /** e.g. `site-down:aheed.merqify.com`, `db-down`, `error-rate`. */
  id: string;
  /** Human label for the subject, e.g. `site down`. */
  label: string;
  /** Host or cell named in the subject. */
  where: string;
  breached: boolean;
  /** One line of safe detail: counts, a threshold, a fixed reason. */
  detail: string;
  link: StaffLink;
}

/** A condition that happened N times since the last check; it never "resolves" (R12). */
export interface EventObservation {
  kind: "event";
  id: string;
  label: string;
  where: string;
  count: number;
  /** One line of safe detail, given the count. */
  detail: string;
  link: StaffLink;
}

export type Observation = StateObservation | EventObservation;

/** What is kept in KV per condition. Absent means no alert outstanding. */
export interface StoredAlert {
  firstAt: string;
  lastSentAt: string;
}

export interface AlertEmail {
  subject: string;
  text: string;
}

export interface AlertDecision {
  emails: AlertEmail[];
  puts: { key: string; value: string }[];
  deletes: string[];
  logs: string[];
}

export interface AlertContext {
  environment: AlertEnvironment;
  /** Origin of the cell's app Worker, for the staff link, e.g. `https://aheed.merqify.com`. */
  appBaseUrl: string;
}

export function alertKey(id: string): string {
  return `${ALERT_KEY_PREFIX}${id}`;
}

export function probeFailuresKey(hostname: string): string {
  return `${PROBE_FAILURES_KEY_PREFIX}${hostname}`;
}

/** A stored value that does not parse is treated as no stored alert (R14). */
export function parseStoredAlert(value: string | null): StoredAlert | null {
  if (value === null) return null;
  try {
    const parsed = JSON.parse(value) as Partial<StoredAlert>;
    if (
      typeof parsed.firstAt === "string" &&
      typeof parsed.lastSentAt === "string" &&
      !Number.isNaN(Date.parse(parsed.firstAt)) &&
      !Number.isNaN(Date.parse(parsed.lastSentAt))
    ) {
      return { firstAt: parsed.firstAt, lastSentAt: parsed.lastSentAt };
    }
  } catch {
    // fall through
  }
  return null;
}

function subject(kind: "ALERT" | "RESOLVED", ctx: AlertContext, label: string, where: string) {
  const tag = ctx.environment === "staging" ? "[STAGING] " : "";
  return `[${kind}] ${tag}${label}: ${where}`;
}

function linkLine(ctx: AlertContext, link: StaffLink): string[] {
  return link === null ? [] : [`Check: ${ctx.appBaseUrl}/staff/${link}`];
}

function minutesBetween(fromIso: string, to: Date): number {
  return Math.max(0, Math.round((to.getTime() - Date.parse(fromIso)) / 60000));
}

function alertEmail(ctx: AlertContext, obs: Observation, now: Date, reminderSince?: string) {
  const lines = [
    obs.detail,
    `Where: ${obs.where}`,
    `Time: ${now.toISOString()}`,
    ...(reminderSince ? [`Ongoing since: ${reminderSince}`] : []),
    ...linkLine(ctx, obs.link),
  ];
  return { subject: subject("ALERT", ctx, obs.label, obs.where), text: lines.join("\n") };
}

/**
 * The whole decision for one run (R11, R12). `stored` maps each observation's id to its stored alert,
 * or null when there is none or it could not be read.
 */
export function decideAlerts(input: {
  now: Date;
  ctx: AlertContext;
  observations: readonly Observation[];
  stored: Readonly<Record<string, StoredAlert | null>>;
}): AlertDecision {
  const { now, ctx } = input;
  const decision: AlertDecision = { emails: [], puts: [], deletes: [], logs: [] };
  const nowIso = now.toISOString();

  for (const obs of input.observations) {
    const stored = input.stored[obs.id] ?? null;
    const key = alertKey(obs.id);
    const dueAgain =
      stored === null || now.getTime() - Date.parse(stored.lastSentAt) >= ALERT_REPEAT_MS;

    if (obs.kind === "state") {
      if (obs.breached) {
        if (stored === null) {
          decision.emails.push(alertEmail(ctx, obs, now));
          decision.puts.push({
            key,
            value: JSON.stringify({ firstAt: nowIso, lastSentAt: nowIso }),
          });
        } else if (dueAgain) {
          decision.emails.push(alertEmail(ctx, obs, now, stored.firstAt));
          decision.puts.push({
            key,
            value: JSON.stringify({ firstAt: stored.firstAt, lastSentAt: nowIso }),
          });
        }
      } else if (stored !== null) {
        decision.emails.push({
          subject: subject("RESOLVED", ctx, obs.label, obs.where),
          text: [
            `Cleared after ${minutesBetween(stored.firstAt, now)} minutes.`,
            `Started: ${stored.firstAt}`,
            `Cleared: ${nowIso}`,
            `Where: ${obs.where}`,
          ].join("\n"),
        });
        decision.deletes.push(key);
      }
      continue;
    }

    if (obs.count < 1) continue;
    if (!dueAgain) {
      decision.logs.push(
        `alert suppressed: ${obs.id} count=${obs.count} (emailed within the hour)`,
      );
      continue;
    }
    decision.emails.push(alertEmail(ctx, obs, now));
    decision.puts.push({ key, value: JSON.stringify({ firstAt: nowIso, lastSentAt: nowIso }) });
  }

  return decision;
}

/** Why one 4-minute check failed: a fixed string, never a response body. */
export type ProbeResult = { ok: true } | { ok: false; reason: string };

/**
 * One host's consecutive-failure count after a check (R3). `write` is null when the stored value
 * need not change, so a passing host that was already passing costs no KV write.
 */
export function nextProbeFailures(
  previous: number,
  result: ProbeResult,
): { failures: number; breached: boolean; write: "put" | "delete" | null } {
  if (result.ok) {
    return { failures: 0, breached: false, write: previous > 0 ? "delete" : null };
  }
  const failures = previous + 1;
  return { failures, breached: failures >= SITE_DOWN_AFTER_FAILURES, write: "put" };
}

/** A stored count that does not parse counts as zero failures. */
export function parseFailures(value: string | null): number {
  if (value === null) return 0;
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * The probe list (R2, R4). Comma-separated, blanks dropped; throws when two URLs share a hostname,
 * because state is keyed by hostname (R3) and two URLs would overwrite each other's count.
 */
export function parseProbeUrls(value: string | undefined): URL[] {
  if (!value) return [];
  const urls = value
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .map((s) => new URL(s));
  const seen = new Set<string>();
  for (const url of urls) {
    if (seen.has(url.hostname)) {
      throw new Error(`ALERT_PROBE_URLS names ${url.hostname} twice`);
    }
    seen.add(url.hostname);
  }
  return urls;
}

/** The site-down observation for one host after its check. */
export function siteDownObservation(
  url: URL,
  breached: boolean,
  result: ProbeResult,
  failures: number,
): StateObservation {
  return {
    kind: "state",
    id: `site-down:${url.hostname}`,
    label: "site down",
    where: url.hostname,
    breached,
    detail: result.ok
      ? `${url.href} is answering again.`
      : `${url.href} failed ${failures} checks in a row, 4 minutes apart (last: ${result.reason}).`,
    link: null,
  };
}

/** The database-down observation after the 15-minute health check and its retry (R6). */
export function dbDownObservation(
  cell: string,
  breached: boolean,
  reason: string | null,
): StateObservation {
  return {
    kind: "state",
    id: "db-down",
    label: "database down",
    where: cell,
    breached,
    detail: breached
      ? `/api/health failed twice, 30 seconds apart (last: ${reason ?? "unknown"}).`
      : "/api/health reports the database answering.",
    link: null,
  };
}

/**
 * The route's findings (R8), shaped exactly as `/api/jobs/check-alerts` returns them. Only counts,
 * so nothing else can reach an email.
 */
export interface AlertFindings {
  checkedAt: string;
  since: string;
  errorRate: { count: number; threshold: number; baselinePer15m: number; breached: boolean };
  paymentRefused: number;
  paymentStuck: number;
  webhookMissed: number;
  checkoutErrors: number;
}

function isCount(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0;
}

/** Validates a route response body; null when it is not the expected shape. */
export function parseFindings(body: unknown): AlertFindings | null {
  if (typeof body !== "object" || body === null) return null;
  const b = body as Record<string, unknown>;
  const er = b.errorRate as Record<string, unknown> | undefined;
  if (
    typeof b.checkedAt !== "string" ||
    Number.isNaN(Date.parse(b.checkedAt)) ||
    typeof b.since !== "string" ||
    !er ||
    !isCount(er.count) ||
    !isCount(er.threshold) ||
    typeof er.baselinePer15m !== "number" ||
    typeof er.breached !== "boolean" ||
    !isCount(b.paymentRefused) ||
    !isCount(b.paymentStuck) ||
    !isCount(b.webhookMissed) ||
    !isCount(b.checkoutErrors)
  ) {
    return null;
  }
  return {
    checkedAt: b.checkedAt,
    since: b.since,
    errorRate: {
      count: er.count,
      threshold: er.threshold,
      baselinePer15m: er.baselinePer15m,
      breached: er.breached,
    },
    paymentRefused: b.paymentRefused,
    paymentStuck: b.paymentStuck,
    webhookMissed: b.webhookMissed,
    checkoutErrors: b.checkoutErrors,
  };
}

/** The five observations the route's findings produce (R8, R11, R12). */
export function findingsObservations(cell: string, f: AlertFindings): Observation[] {
  const since = `since ${f.since}`;
  return [
    {
      kind: "state",
      id: "error-rate",
      label: "error rate",
      where: cell,
      breached: f.errorRate.breached,
      detail: f.errorRate.breached
        ? `${f.errorRate.count} errors in the last 15 minutes (threshold ${f.errorRate.threshold}; 7-day baseline ${f.errorRate.baselinePer15m.toFixed(2)} per 15 minutes).`
        : `Error rate back under its threshold (${f.errorRate.count} in the last 15 minutes).`,
      link: "errors",
    },
    {
      kind: "event",
      id: "payment-refused",
      label: "payment refused",
      where: cell,
      count: f.paymentRefused,
      detail: `${f.paymentRefused} Stripe payment(s) refused as not matching their order, ${since}.`,
      link: "payments",
    },
    {
      kind: "event",
      id: "payment-stuck",
      label: "payment stuck",
      where: cell,
      count: f.paymentStuck,
      detail: `${f.paymentStuck} order(s) the payment sweep gave up on, ${since}.`,
      link: "payments",
    },
    {
      kind: "event",
      id: "webhook-missed",
      label: "Stripe webhook missed",
      where: cell,
      count: f.webhookMissed,
      detail: `${f.webhookMissed} paid order(s) confirmed by the sweep because Stripe's webhook never did, ${since}.`,
      link: "payments",
    },
    {
      kind: "event",
      id: "checkout-errors",
      label: "checkout errors",
      where: cell,
      count: f.checkoutErrors,
      detail: `${f.checkoutErrors} error(s) on checkout pages or the Stripe webhook, ${since}.`,
      link: "errors",
    },
  ];
}
