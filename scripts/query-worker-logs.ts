import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { parse as parseDotenv } from "dotenv";

/**
 * Read persisted Workers Logs — `npx tsx scripts/query-worker-logs.ts --help` (#246).
 *
 * ## Why this exists
 *
 * P7d (#218) turned on `[observability]` in `wrangler.toml`, but nothing ever proved the logs it
 * keeps arrive or can be read back: `wrangler tail` failed with `fetch failed` from the dev machine,
 * and the dashboard needed an interactive login. #437's alerting is worthless on logs nobody can
 * read, so this script is the repeatable proof, and the evidence route #437 and #440 reuse.
 *
 * ## Why curl, not fetch
 *
 * From the dev machine Node's `fetch` to `api.cloudflare.com` is reset (`ECONNRESET`) — that is the
 * real cause of wrangler's `fetch failed` — while `curl` gets through, with occasional resets of its
 * own (`curl: (35)`). Every call therefore spawns `curl` and is retried on transport failure.
 *
 * ## Credentials
 *
 * `CLOUDFLARE_OBSERVABILITY_TOKEN` (Workers Observability: Read, Workers Scripts: Read) and
 * `CLOUDFLARE_ACCOUNT_ID`, read ONLY from the `--env-file` given — never from `process.env`, so an
 * exported variable from another session can never point this at the wrong account. The token is
 * handed to curl on stdin (`-K -`), never in its argument list, and is never printed.
 * `docs/developer-portal/env-setup.md` → "Workers Logs read token (#246)".
 *
 * ## Read-only
 *
 * The only requests it makes are the telemetry query (a POST that reads), the script-settings GET,
 * and, in probe mode, one GET to the URL you name. Nothing is written anywhere.
 */

const API = "https://api.cloudflare.com/client/v4";
const TOKEN_KEY = "CLOUDFLARE_OBSERVABILITY_TOKEN";
const ACCOUNT_KEY = "CLOUDFLARE_ACCOUNT_ID";

export const MAX_ATTEMPTS = 3;
export const RETRY_DELAY_MS = 2_000;
export const PROBE_POLL_MS = 15_000;
const CURL_TIMEOUT_S = "30";

const USAGE = `Read persisted Workers Logs (#246). Read-only.

Usage:
  npx tsx scripts/query-worker-logs.ts --env-file <file> <mode flags>

Modes:
  query     --service <name> [--since 15m] [--contains <text>] [--limit 100]
            List one Worker's persisted events in [now - since, now].
  probe     --probe <url> --service <name> [--timeout 180]
            Send one GET carrying a random logprobe= marker, then poll every 15s until
            it appears in the Worker's persisted logs. Exit 0 found, 1 not found.
  settings  --settings <name> [<name>...]
            Read each Worker's deployed observability settings. Exit 0 only if every
            one has logs enabled and persisted.

  --env-file must hold ${TOKEN_KEY} and ${ACCOUNT_KEY}
  (secrets/merqify-staging.vars or secrets/merqify-production.vars).

Exit codes: 0 ok, 1 check failed or API/transport error, 2 bad arguments or missing credentials.`;

// ---- Ports ------------------------------------------------------------------------------------

export type CurlResult = { code: number; stdout: string; stderr: string };
/** Runs curl with `args`, writing `stdin` to it. Injected so tests never touch the network. */
export type CurlRunner = (args: string[], stdin: string) => CurlResult;

export type Io = {
  out: (line: string) => void;
  err: (line: string) => void;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  readFile: (path: string) => string | null;
  marker: () => string;
};

export const defaultCurlRunner: CurlRunner = (args, stdin) => {
  const r = spawnSync("curl", args, {
    input: stdin,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return { code: r.status ?? 1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
};

const defaultIo: Io = {
  out: (l) => console.log(l),
  err: (l) => console.error(l),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => Date.now(),
  readFile: (p) => (existsSync(p) ? readFileSync(p, "utf8") : null),
  marker: () => randomBytes(9).toString("hex"),
};

// ---- Arguments --------------------------------------------------------------------------------

export type Parsed =
  | { mode: "help" }
  | {
      mode: "query";
      envFile?: string;
      service: string;
      sinceMs: number;
      contains?: string;
      limit: number;
    }
  | { mode: "probe"; envFile?: string; service: string; url: string; timeoutS: number }
  | { mode: "settings"; envFile?: string; names: string[] }
  | { mode: "error"; message: string };

/** `15m`, `2h`, `30s`, `1d` → milliseconds; null if malformed. */
export function parseDuration(text: string): number | null {
  const m = /^(\d+)([smhd])$/.exec(text.trim());
  if (!m) return null;
  const unit = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2] as "s" | "m" | "h" | "d"];
  return Number(m[1]) * unit;
}

export function parseArgs(argv: string[]): Parsed {
  if (argv.length === 0 || argv.includes("--help") || argv.includes("-h")) return { mode: "help" };
  const flags = new Map<string, string>();
  let names: string[] | null = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--settings") {
      names = [];
      while (i + 1 < argv.length && !argv[i + 1].startsWith("--")) names.push(argv[++i]);
      continue;
    }
    if (!a.startsWith("--")) return { mode: "error", message: `unexpected argument: ${a}` };
    const v = argv[i + 1];
    if (v === undefined || v.startsWith("--"))
      return { mode: "error", message: `${a} needs a value` };
    flags.set(a.slice(2), v);
    i++;
  }
  const known = new Set(["env-file", "service", "since", "contains", "limit", "probe", "timeout"]);
  for (const k of flags.keys())
    if (!known.has(k)) return { mode: "error", message: `unknown flag: --${k}` };
  const envFile = flags.get("env-file");

  if (names !== null) {
    if (names.length === 0)
      return { mode: "error", message: "--settings needs at least one Worker name" };
    return { mode: "settings", envFile, names };
  }
  const service = flags.get("service");
  if (!service)
    return { mode: "error", message: "--service <name> is required (or use --settings)" };
  if (flags.has("probe")) {
    const timeoutS = Number(flags.get("timeout") ?? "180");
    if (!Number.isInteger(timeoutS) || timeoutS <= 0)
      return { mode: "error", message: "--timeout must be a positive whole number of seconds" };
    return { mode: "probe", envFile, service, url: flags.get("probe")!, timeoutS };
  }
  const sinceMs = parseDuration(flags.get("since") ?? "15m");
  if (sinceMs === null)
    return { mode: "error", message: "--since must look like 15m, 2h, 30s or 1d" };
  const limit = Number(flags.get("limit") ?? "100");
  if (!Number.isInteger(limit) || limit <= 0)
    return { mode: "error", message: "--limit must be a positive whole number" };
  return { mode: "query", envFile, service, sinceMs, contains: flags.get("contains"), limit };
}

// ---- Credentials ------------------------------------------------------------------------------

export type Credentials = { token: string; accountId: string };

/** From the env FILE only — deliberately never `process.env` (see the header). */
export function loadCredentials(
  envFile: string | undefined,
  readFile: Io["readFile"],
): { ok: true; creds: Credentials } | { ok: false; message: string } {
  if (!envFile)
    return {
      ok: false,
      message: `--env-file is required (a file holding ${TOKEN_KEY} and ${ACCOUNT_KEY})`,
    };
  const text = readFile(envFile);
  if (text === null) return { ok: false, message: `--env-file ${envFile} does not exist` };
  const vars = parseDotenv(text);
  for (const key of [TOKEN_KEY, ACCOUNT_KEY]) {
    if (!vars[key]?.trim())
      return { ok: false, message: `${key} is missing or empty in ${envFile}` };
  }
  return {
    ok: true,
    creds: { token: vars[TOKEN_KEY].trim(), accountId: vars[ACCOUNT_KEY].trim() },
  };
}

// ---- Transport --------------------------------------------------------------------------------

export class TransportError extends Error {
  constructor(readonly curlCode: number) {
    super(
      `transport failed after ${MAX_ATTEMPTS} attempts (last curl exit code ${curlCode}${curlCode === 0 ? ", empty body" : ""})`,
    );
  }
}
export class ApiError extends Error {
  constructor(readonly messages: string[]) {
    super(`Cloudflare API error: ${messages.join("; ") || "unknown"}`);
  }
}

type Deps = { runner: CurlRunner; io: Io };

/** One curl call with R3's retry rules. Returns stdout. `token` (if any) goes on stdin only. */
export async function curlWithRetry(deps: Deps, args: string[], token?: string): Promise<string> {
  const stdin = token ? `header = "Authorization: Bearer ${token}"\n` : "";
  const fullArgs = ["-sS", "--max-time", CURL_TIMEOUT_S, ...(token ? ["-K", "-"] : []), ...args];
  let lastCode = 0;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const r = deps.runner(fullArgs, stdin);
    if (r.code === 0 && r.stdout.trim() !== "") return r.stdout;
    lastCode = r.code;
    if (attempt < MAX_ATTEMPTS) await deps.io.sleep(RETRY_DELAY_MS);
  }
  throw new TransportError(lastCode);
}

/** A Cloudflare v4 call: transport retried, `success: false` reported and NOT retried. */
async function cloudflare(
  deps: Deps,
  creds: Credentials,
  path: string,
  body?: unknown,
): Promise<unknown> {
  const args =
    body === undefined
      ? [`${API}/accounts/${creds.accountId}${path}`]
      : [
          "-X",
          "POST",
          "-H",
          "Content-Type: application/json",
          "--data-raw",
          JSON.stringify(body),
          `${API}/accounts/${creds.accountId}${path}`,
        ];
  const raw = await curlWithRetry(deps, args, creds.token);
  let json: { success?: boolean; errors?: { message?: string }[]; result?: unknown };
  try {
    json = JSON.parse(raw);
  } catch {
    throw new ApiError(["response was not JSON"]);
  }
  if (json.success !== true)
    throw new ApiError((json.errors ?? []).map((e) => String(e.message ?? "")));
  return json.result;
}

// ---- Query ------------------------------------------------------------------------------------

export type LogEvent = {
  timestamp: number;
  service: string;
  outcome: string;
  status: number | null;
  url: string | null;
  type: string;
};

export function buildQueryBody(
  service: string,
  fromMs: number,
  toMs: number,
  limit: number,
  contains?: string,
) {
  const filters: { key: string; operation: string; type: string; value: string }[] = [
    { key: "$metadata.service", operation: "eq", type: "string", value: service },
  ];
  if (contains)
    filters.push({
      key: "$workers.event.request.url",
      operation: "includes",
      type: "string",
      value: contains,
    });
  return {
    queryId: "adhoc",
    timeframe: { from: fromMs, to: toMs },
    view: "events",
    limit,
    parameters: { filters },
  };
}

type RawEvent = {
  timestamp?: number;
  $metadata?: { service?: string; type?: string };
  $workers?: {
    outcome?: string;
    event?: { request?: { url?: string }; response?: { status?: number } };
  };
};

export function parseEvents(result: unknown): LogEvent[] {
  const raw = ((result as { events?: { events?: RawEvent[] } })?.events?.events ??
    []) as RawEvent[];
  return raw.map((e) => ({
    timestamp: Number(e.timestamp ?? 0),
    service: e.$metadata?.service ?? "-",
    outcome: e.$workers?.outcome ?? "-",
    status:
      typeof e.$workers?.event?.response?.status === "number"
        ? e.$workers.event.response.status
        : null,
    url: e.$workers?.event?.request?.url ?? null,
    type: e.$metadata?.type ?? "-",
  }));
}

export function formatEvent(e: LogEvent): string {
  return `${new Date(e.timestamp).toISOString()}  ${e.service}  ${e.outcome}  ${e.status ?? "-"}  ${e.url ?? "-"}`;
}

export type QueryResult = { events: LogEvent[]; truncated: boolean };

/**
 * Persisted events for one Worker in a window. `contains` is applied server-side (so the limit is
 * spent on matching events) AND client-side (so a looser server match can never leak through).
 * Exported for `scripts/cart-burst.ts`.
 */
export async function queryEvents(
  deps: Deps,
  creds: Credentials,
  q: { service: string; fromMs: number; toMs: number; limit: number; contains?: string },
): Promise<QueryResult> {
  const result = await cloudflare(
    deps,
    creds,
    "/workers/observability/telemetry/query",
    buildQueryBody(q.service, q.fromMs, q.toMs, q.limit, q.contains),
  );
  const all = parseEvents(result);
  const events = q.contains ? all.filter((e) => e.url?.includes(q.contains!)) : all;
  return { events, truncated: all.length >= q.limit };
}

// ---- Settings ---------------------------------------------------------------------------------

type Observability =
  | {
      enabled?: boolean;
      head_sampling_rate?: number;
      logs?: { enabled?: boolean; persist?: boolean; head_sampling_rate?: number };
    }
  | null
  | undefined;

export function settingsVerdict(name: string, obs: Observability): { ok: boolean; line: string } {
  if (!obs) return { ok: false, line: `${name}: observability: none` };
  const ok = obs.enabled === true && obs.logs?.enabled === true && obs.logs?.persist === true;
  const rate = obs.logs?.head_sampling_rate ?? obs.head_sampling_rate ?? "-";
  return {
    ok,
    line: `${name}: enabled ${obs.enabled ?? "-"}, logs.enabled ${obs.logs?.enabled ?? "-"}, persist ${obs.logs?.persist ?? "-"}, head_sampling_rate ${rate}`,
  };
}

// ---- Main -------------------------------------------------------------------------------------

/** The whole command. Returns the exit code; never calls `process.exit` (tests drive it). */
export async function run(
  argv: string[],
  deps: { runner?: CurlRunner; io?: Partial<Io> } = {},
): Promise<number> {
  const io: Io = { ...defaultIo, ...deps.io };
  const d: Deps = { runner: deps.runner ?? defaultCurlRunner, io };
  const p = parseArgs(argv);
  if (p.mode === "help") {
    io.out(USAGE);
    return 0;
  }
  if (p.mode === "error") {
    io.err(`${p.message}\n\n${USAGE}`);
    return 2;
  }
  const loaded = loadCredentials(p.envFile, io.readFile);
  if (!loaded.ok) {
    io.err(loaded.message);
    return 2;
  }
  const creds = loaded.creds;

  try {
    if (p.mode === "query") {
      const now = io.now();
      const r = await queryEvents(d, creds, {
        service: p.service,
        fromMs: now - p.sinceMs,
        toMs: now,
        limit: p.limit,
        contains: p.contains,
      });
      for (const e of r.events) io.out(formatEvent(e));
      io.out(`events: ${r.events.length}`);
      if (r.truncated)
        io.out(
          `TRUNCATED: the API returned the limit (${p.limit}); more events may exist — narrow --since or raise --limit.`,
        );
      return 0;
    }

    if (p.mode === "settings") {
      const failing: string[] = [];
      for (const name of p.names) {
        const result = (await cloudflare(
          d,
          creds,
          `/workers/scripts/${encodeURIComponent(name)}/script-settings`,
        )) as { observability?: Observability };
        const v = settingsVerdict(name, result?.observability);
        io.out(v.line);
        if (!v.ok) failing.push(name);
      }
      if (failing.length > 0) {
        io.err(`FAILED: logs not enabled and persisted on: ${failing.join(", ")}`);
        return 1;
      }
      return 0;
    }

    // probe
    const marker = io.marker();
    const target = `${p.url}${p.url.includes("?") ? "&" : "?"}logprobe=${marker}`;
    io.out(`marker: ${marker}`);
    const sentAt = io.now();
    try {
      // No `-o NUL` / `-w '%{http_code}'`: both fail with curl exit 43 on this Windows setup
      // (CLAUDE.md, #1187/#1677). The body is read and discarded; delivery is what matters here.
      await curlWithRetry(d, [target]);
    } catch (e) {
      if (e instanceof TransportError) {
        io.err(`probe request was never delivered: ${e.message}`);
        return 1;
      }
      throw e;
    }
    const deadline = sentAt + p.timeoutS * 1_000;
    for (;;) {
      await io.sleep(PROBE_POLL_MS);
      const now = io.now();
      const r = await queryEvents(d, creds, {
        service: p.service,
        fromMs: sentAt - 60_000,
        toMs: now,
        limit: 20,
        contains: marker,
      });
      const hit = r.events[0];
      if (hit) {
        io.out(formatEvent(hit));
        io.out(`found after ${Math.round((now - sentAt) / 1_000)}s`);
        return 0;
      }
      if (now >= deadline) {
        io.err(`not found after ${p.timeoutS}s`);
        return 1;
      }
    }
  } catch (e) {
    if (e instanceof TransportError || e instanceof ApiError) {
      io.err(e.message);
      return 1;
    }
    throw e;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exit(1);
    },
  );
}
