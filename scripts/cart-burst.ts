import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { randomBytes } from "node:crypto";
import { CART_COOKIE } from "../lib/storage-keys";
import {
  defaultCurlRunner,
  loadCredentials,
  queryEvents,
  type CurlRunner,
  type Io,
  type LogEvent,
} from "./query-worker-logs";

/**
 * Re-run #236's pattern C with server-side records — `npx tsx scripts/cart-burst.ts --help` (#246).
 *
 * August's run (docs/developer-portal/nfr-baseline.md → "#236 — the cart-mutation ceiling") saw 3 of
 * 20 simultaneous `addToCart` POSTs fail at the connection level and could not say whether the
 * Worker or the client caused it, because no server-side record existed. This sends the same burst
 * with every request tagged (`?burst=<marker>-…`), then joins each request's client outcome to the
 * Worker's own persisted log entry.
 *
 * Two additions make the join honest on a machine whose connections to Cloudflare are sometimes
 * reset on their own (#246 Propose):
 * - a CONTROL phase of sequential health GETs, measuring that background reset rate;
 * - LOG COMPLETENESS, the share of client successes that have a server record. A client failure with
 *   no server record means "never reached the Worker" only when successes are fully logged.
 *
 * It writes to a guest cart, so it refuses every host but the three staging hosts. The guest-cart
 * reaper removes the cart. Bursts use Node `fetch` (undici), as August's did, so the client side is
 * comparable; the log query goes through query-worker-logs.ts's curl transport.
 */

export const STAGING_HOSTS: ReadonlySet<string> = new Set([
  "aheed-staging.merqify.com",
  "srimart-staging.merqify.com",
  "staging.aheedfoodcentre.co.uk",
]);

const CONTROL_COUNT = 20;
const SETTLE_MS = 90_000;
const LOG_LIMIT = 1_000;

const USAGE = `Re-run #236 pattern C with server-side records (#246). Staging hosts only.

Usage:
  npx tsx scripts/cart-burst.ts --env-file <file> --base-url <https://staging-host>
    --product-path </products/slug> --product-id <uuid> --action-id <addToCart action id>
    [--runs 3] [--concurrency 20]

Order: 20 sequential control GETs to /api/health, one addToCart for a guest cookie, then
<runs> bursts of <concurrency> simultaneous addToCart POSTs; waits 90s, then joins each request
to its persisted log entry. Allowed hosts: ${[...STAGING_HOSTS].join(", ")}.`;

// ---- Types ------------------------------------------------------------------------------------

export type Phase = "control" | "cookie" | `r${number}`;
export type ClientOutcome = {
  tag: string;
  phase: Phase;
  ok: boolean;
  status: number | null;
  error: string | null;
  ms: number;
};
export type Klass =
  | "OK"
  | "CLIENT_FAILED_SERVER_OK"
  | "CLIENT_FAILED_SERVER_ERROR"
  | "CLIENT_FAILED_NO_RECORD"
  | "CLIENT_OK_NO_RECORD";

export type BurstArgs = {
  envFile?: string;
  baseUrl: URL;
  productPath: string;
  productId: string;
  actionId: string;
  runs: number;
  concurrency: number;
};

// ---- Pure parts -------------------------------------------------------------------------------

export function parseBurstArgs(
  argv: string[],
): { ok: true; args: BurstArgs } | { ok: false; message: string; help?: boolean } {
  if (argv.length === 0 || argv.includes("--help"))
    return { ok: false, message: USAGE, help: true };
  const f = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i];
    const v = argv[i + 1];
    if (!k.startsWith("--") || v === undefined || v.startsWith("--"))
      return { ok: false, message: `bad argument near ${k}\n\n${USAGE}` };
    f.set(k.slice(2), v);
  }
  for (const k of ["base-url", "product-path", "product-id", "action-id"]) {
    if (!f.get(k)) return { ok: false, message: `--${k} is required\n\n${USAGE}` };
  }
  let baseUrl: URL;
  try {
    baseUrl = new URL(f.get("base-url")!);
  } catch {
    return { ok: false, message: `--base-url is not a URL` };
  }
  if (!isAllowedHost(baseUrl)) {
    return {
      ok: false,
      message: `refused: ${baseUrl.host} is not a staging host (${[...STAGING_HOSTS].join(", ")}). This script writes to a cart and never runs against production.`,
    };
  }
  // Git Bash rewrites a bare `/products/x` argument into `C:/Program Files/Git/products/x`
  // (CLAUDE.md, #1187) — refuse it here rather than POST to a nonsense URL.
  if (!f.get("product-path")!.startsWith("/")) {
    return {
      ok: false,
      message: `--product-path must start with "/" (got ${f.get("product-path")}). In Git Bash, prefix the command with MSYS_NO_PATHCONV=1.`,
    };
  }
  const runs = Number(f.get("runs") ?? "3");
  const concurrency = Number(f.get("concurrency") ?? "20");
  if (!Number.isInteger(runs) || runs < 1 || !Number.isInteger(concurrency) || concurrency < 1) {
    return { ok: false, message: "--runs and --concurrency must be positive whole numbers" };
  }
  return {
    ok: true,
    args: {
      envFile: f.get("env-file"),
      baseUrl,
      productPath: f.get("product-path")!,
      productId: f.get("product-id")!,
      actionId: f.get("action-id")!,
      runs,
      concurrency,
    },
  };
}

export function isAllowedHost(url: URL): boolean {
  return url.protocol === "https:" && STAGING_HOSTS.has(url.host);
}

/** A server record is an error when its outcome is not `ok` or its status is 5xx (R11). */
export function isServerError(e: LogEvent): boolean {
  return e.outcome !== "ok" || (e.status !== null && e.status >= 500);
}

export function classify(client: ClientOutcome, server: LogEvent | undefined): Klass {
  if (client.ok) return server ? "OK" : "CLIENT_OK_NO_RECORD";
  if (!server) return "CLIENT_FAILED_NO_RECORD";
  return isServerError(server) ? "CLIENT_FAILED_SERVER_ERROR" : "CLIENT_FAILED_SERVER_OK";
}

/** The invocation record for each tag (console-log events for the same request are ignored). */
export function indexServerEvents(events: LogEvent[]): Map<string, LogEvent> {
  const byTag = new Map<string, LogEvent>();
  for (const e of events) {
    if (e.type !== "cf-worker-event" || !e.url) continue;
    const tag = new URL(e.url).searchParams.get("burst");
    if (tag && !byTag.has(tag)) byTag.set(tag, e);
  }
  return byTag;
}

/** "a/b (p%)", or "n/a" when b is 0. */
export function ratio(a: number, b: number): string {
  if (b === 0) return "n/a";
  return `${a}/${b} (${Math.round((a / b) * 1000) / 10}%)`;
}

export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
}

export type Report = { lines: string[] };

export function buildReport(
  outcomes: ClientOutcome[],
  server: Map<string, LogEvent>,
  truncated: boolean,
  runs: number,
): Report {
  const lines: string[] = [];
  const classed = outcomes.map((o) => ({
    o,
    s: server.get(o.tag),
    k: classify(o, server.get(o.tag)),
  }));

  lines.push("per request:");
  for (const { o, s, k } of classed) {
    const client = o.ok ? `${o.status}` : (o.error ?? `${o.status}`);
    const srv = s ? `${s.outcome} ${s.status ?? "-"}` : "no record";
    lines.push(`  ${o.tag}  client=${client}  ${o.ms}ms  server=${srv}  ${k}`);
  }

  const control = outcomes.filter((o) => o.phase === "control");
  lines.push(`control failure rate: ${ratio(control.filter((o) => !o.ok).length, control.length)}`);

  lines.push("per run:");
  lines.push(
    "  run  attempts  client_failed  OK  CLIENT_FAILED_SERVER_OK  CLIENT_FAILED_SERVER_ERROR  CLIENT_FAILED_NO_RECORD  CLIENT_OK_NO_RECORD  success_p50_ms  success_max_ms",
  );
  for (let r = 1; r <= runs; r++) {
    const inRun = classed.filter((c) => c.o.phase === `r${r}`);
    const count = (k: Klass) => inRun.filter((c) => c.k === k).length;
    const okMs = inRun.filter((c) => c.o.ok).map((c) => c.o.ms);
    lines.push(
      `  r${r}  ${inRun.length}  ${inRun.filter((c) => !c.o.ok).length}  ${count("OK")}  ${count("CLIENT_FAILED_SERVER_OK")}  ${count("CLIENT_FAILED_SERVER_ERROR")}  ${count("CLIENT_FAILED_NO_RECORD")}  ${count("CLIENT_OK_NO_RECORD")}  ${percentile(okMs, 50) ?? "n/a"}  ${percentile(okMs, 100) ?? "n/a"}`,
    );
  }

  const successes = classed.filter((c) => c.o.ok);
  const completeness = ratio(successes.filter((c) => c.s).length, successes.length);
  lines.push(
    `log completeness: ${completeness}${truncated ? " (UNRELIABLE: log fetch truncated)" : ""}`,
  );
  if (truncated)
    lines.push(
      `TRUNCATED: the log fetch hit its limit (${LOG_LIMIT}); some server records may be missing.`,
    );
  return { lines };
}

// ---- Effects ----------------------------------------------------------------------------------

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

async function timed(
  tag: string,
  phase: Phase,
  go: () => Promise<Response>,
): Promise<{ outcome: ClientOutcome; res?: Response }> {
  const start = performance.now();
  try {
    const res = await go();
    await res.arrayBuffer();
    return {
      outcome: {
        tag,
        phase,
        ok: res.status < 400,
        status: res.status,
        error: null,
        ms: Math.round(performance.now() - start),
      },
      res,
    };
  } catch (e) {
    // undici puts the real reason on `cause` (ECONNRESET, UND_ERR_SOCKET, "other side closed").
    const cause = (e as { cause?: { code?: string; message?: string } }).cause;
    return {
      outcome: {
        tag,
        phase,
        ok: false,
        status: null,
        error: cause?.code ?? cause?.message ?? (e as Error).message,
        ms: Math.round(performance.now() - start),
      },
    };
  }
}

export async function runBurst(
  argv: string[],
  deps: { fetch?: FetchLike; runner?: CurlRunner; io?: Partial<Io> } = {},
): Promise<number> {
  const io: Io = {
    out: (l) => console.log(l),
    err: (l) => console.error(l),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    now: () => Date.now(),
    readFile: () => null,
    marker: () => randomBytes(6).toString("hex"),
    ...deps.io,
  };
  const doFetch: FetchLike = deps.fetch ?? ((u, i) => fetch(u, i));
  const parsed = parseBurstArgs(argv);
  if (!parsed.ok) {
    (parsed.help ? io.out : io.err)(parsed.message);
    return parsed.help ? 0 : 2;
  }
  const a = parsed.args;
  const loaded = loadCredentials(a.envFile, io.readFile);
  if (!loaded.ok) {
    io.err(loaded.message);
    return 2;
  }

  const marker = `cb${io.marker()}`;
  const startedAt = io.now();
  const outcomes: ClientOutcome[] = [];
  io.out(`run marker: ${marker}  host: ${a.baseUrl.host}`);

  // 1. Control: this machine's own reset rate, on a request that writes nothing.
  for (let i = 1; i <= CONTROL_COUNT; i++) {
    const tag = `${marker}-control-${i}`;
    const u = new URL("/api/health", a.baseUrl);
    u.searchParams.set("burst", tag);
    outcomes.push((await timed(tag, "control", () => doFetch(u.href, { method: "GET" }))).outcome);
  }

  const post = (tag: string, cookie: string | null) => {
    const u = new URL(a.productPath, a.baseUrl);
    u.searchParams.set("burst", tag);
    const headers: Record<string, string> = {
      "Next-Action": a.actionId,
      "Content-Type": "text/plain;charset=UTF-8",
      Accept: "text/x-component",
    };
    if (cookie) headers.Cookie = cookie;
    return () =>
      doFetch(u.href, { method: "POST", headers, body: JSON.stringify([a.productId, 1]) });
  };

  // 2. Cookie: one add, so every burst request shares one guest cart (as August's did).
  let cookie: string | null = null;
  let last = "";
  for (let attempt = 1; attempt <= 3 && !cookie; attempt++) {
    const tag = `${marker}-cookie-${attempt}`;
    const { outcome, res } = await timed(tag, "cookie", post(tag, null));
    outcomes.push(outcome);
    last = outcome.error ?? `HTTP ${outcome.status}`;
    const set = res?.headers.getSetCookie?.() ?? [];
    const guest = set.map((c) => c.split(";")[0]).find((c) => c.startsWith(`${CART_COOKIE}=`));
    if (guest) cookie = guest;
  }
  if (!cookie) {
    for (const o of outcomes)
      io.err(`  ${o.tag}  ${o.ok ? o.status : (o.error ?? o.status)}  ${o.ms}ms`);
    io.err(`no ${CART_COOKIE} guest cookie after 3 attempts (last: ${last}); no burst sent.`);
    return 1;
  }

  // 3. Bursts.
  for (let r = 1; r <= a.runs; r++) {
    const batch = Array.from({ length: a.concurrency }, (_, i) => {
      const tag = `${marker}-r${r}-${i + 1}`;
      return timed(tag, `r${r}`, post(tag, cookie));
    });
    for (const { outcome } of await Promise.all(batch)) outcomes.push(outcome);
    io.out(
      `run r${r}: ${outcomes.filter((o) => o.phase === `r${r}` && !o.ok).length}/${a.concurrency} client failures`,
    );
  }

  // 4. Join with persisted logs.
  io.out(`waiting ${SETTLE_MS / 1000}s for logs to settle…`);
  await io.sleep(SETTLE_MS);
  const service = serviceFor(a.baseUrl.host);
  const logs = await queryEvents({ runner: deps.runner ?? defaultCurlRunner, io }, loaded.creds, {
    service,
    fromMs: startedAt - 60_000,
    toMs: io.now(),
    limit: LOG_LIMIT,
    contains: marker,
  });
  io.out(`server records for ${marker}: ${logs.events.length} (service ${service})`);
  const report = buildReport(
    outcomes.filter((o) => o.phase !== "cookie"),
    indexServerEvents(logs.events),
    logs.truncated,
    a.runs,
  );
  for (const l of report.lines) io.out(l);
  return 0;
}

/** Which Worker serves a staging host (wrangler.toml routes). */
export function serviceFor(host: string): string {
  return host === "staging.aheedfoodcentre.co.uk" ? "afc-store-staging" : "aheed-store-staging";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runBurst(process.argv.slice(2), {
    io: { readFile: (p) => (existsSync(p) ? readFileSync(p, "utf8") : null) },
  }).then(
    (code) => process.exit(code),
    (error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exit(1);
    },
  );
}
