import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseEnvFile } from "./lib/env-file";
import {
  curlJson,
  defaultCurlRunner,
  TransportError,
  type CurlDeps,
  type HttpMethod,
} from "./lib/curl-json";
import type { NeonUsageSnapshotWire } from "../lib/neon-usage";

/**
 * #1975 — the daily Neon usage collector. Run `npx tsx scripts/neon-usage-report.ts --help`.
 *
 * Reads each Neon project the owner has a key for, and (with `--push`) sends the FIGURES ONLY to
 * `POST /api/platform/neon-usage` on the platform cell, where Platform admin → Costs shows them. Run
 * once a day by a Windows scheduled task on the owner's machine (operator runbook, "Daily Neon usage
 * report (#1975)").
 *
 * ## What it can never do
 *
 * - **Read a production key unasked.** It reads `secrets/neon-staging.vars`, and
 *   `secrets/neon-production.vars` only with `--include-production`, which only the owner's
 *   scheduled task passes (env-setup.md, "Neon API keys": the assistant never reads that file).
 * - **Change anything in Neon.** Every Neon request goes through `neon()`, which refuses anything but
 *   the two GETs in `ALLOWED_NEON_REQUESTS` before curl runs.
 * - **Send anywhere but the platform.** The push host is fixed per target in `PUSH_HOSTS`; no
 *   argument takes a URL.
 * - **Print a secret.** Keys and the ingest token go to curl through stdin, never in argv, a body or
 *   a file, and every printed error passes through `redact` first.
 *
 * The ingest token lives in the same owner-only key file as the Neon keys
 * (`NEON_USAGE_INGEST_TOKEN_STAGING` / `_PRODUCTION`), so the collector never opens a Worker's vars
 * file, which also holds database and deploy credentials.
 */

const NEON_API = "https://console.neon.tech/api/v2";
const STAGING_VARS = "neon-staging.vars";
const PRODUCTION_VARS = "neon-production.vars";
const KEY_PREFIX = "NEON_API_KEY_";
const ID_PREFIX = "NEON_PROJECT_ID_";

/** Project ids already documented in env-setup.md ("Neon API keys"), used when no id is given. */
export const DEFAULT_PROJECT_IDS: Readonly<Record<string, string>> = Object.freeze({
  SHOPLOCAL_STAGING: "bitter-rice-10528239",
  AFC_STAGING: "damp-butterfly-04422747",
});

export type PushTarget = "staging" | "production";

/** The platform cell for each target: the `staging` and `production` Workers (aheed-store-*). */
export const PUSH_HOSTS: Readonly<Record<PushTarget, string>> = Object.freeze({
  staging: "aheed-staging.merqify.com",
  production: "aheed.merqify.com",
});
export const PUSH_PATH = "/api/platform/neon-usage";
export const PUSH_TOKEN_HEADER = "x-job-token";
const PUSH_TOKEN_KEY: Readonly<Record<PushTarget, string>> = Object.freeze({
  staging: "NEON_USAGE_INGEST_TOKEN_STAGING",
  production: "NEON_USAGE_INGEST_TOKEN_PRODUCTION",
});

export const ALLOWED_NEON_REQUESTS: readonly { method: HttpMethod; path: RegExp }[] = [
  { method: "GET", path: /^\/projects\/[a-z0-9-]+$/ },
  { method: "GET", path: /^\/projects\/[a-z0-9-]+\/endpoints$/ },
];

export const CSV_COLUMNS = [
  "snapshotAt",
  "name",
  "projectId",
  "periodStart",
  "computeCuSeconds",
  "activeSeconds",
  "endpointCount",
  "minCuMilli",
  "maxCuMilli",
  "suspendTimeoutSeconds",
] as const satisfies readonly (keyof NeonUsageSnapshotWire)[];

export function defaultOutDir(env: NodeJS.ProcessEnv = process.env): string {
  return env.LOCALAPPDATA
    ? join(env.LOCALAPPDATA, "MerQify", "neon-usage")
    : join(homedir(), ".merqify", "neon-usage");
}

const USAGE = `Daily Neon usage collector (#1975). Reads only; sends figures, never keys.

Usage:
  npx tsx scripts/neon-usage-report.ts [--include-production] [--push staging|production]
                                       [--secrets-dir <dir>] [--out <dir>]

  --include-production  also read <secrets-dir>/${PRODUCTION_VARS} (the owner's scheduled task only)
  --push <target>       send the snapshots to https://<host>${PUSH_PATH}
                          staging    -> ${PUSH_HOSTS.staging}  (token ${PUSH_TOKEN_KEY.staging} in ${STAGING_VARS})
                          production -> ${PUSH_HOSTS.production}  (token ${PUSH_TOKEN_KEY.production} in ${PRODUCTION_VARS}; needs --include-production)
  --secrets-dir <dir>   where the key files are (default: ./secrets)
  --out <dir>           where usage.csv and last-push.json go (default: ${defaultOutDir()})

Key files: <secrets-dir>/${STAGING_VARS} always, <secrets-dir>/${PRODUCTION_VARS} with --include-production.
Each ${KEY_PREFIX}<NAME> needs ${ID_PREFIX}<NAME> beside it (defaults exist for ${Object.keys(DEFAULT_PROJECT_IDS).join(", ")}).`;

// ---- Arguments --------------------------------------------------------------------------------

export type Options = {
  includeProduction: boolean;
  push: PushTarget | null;
  secretsDir: string;
  out: string;
};

export type Parsed =
  { mode: "help" } | { mode: "run"; options: Options } | { mode: "error"; message: string };

export function parseArgs(argv: string[], defaults: { out: string }): Parsed {
  if (argv.includes("--help") || argv.includes("-h")) return { mode: "help" };
  const options: Options = {
    includeProduction: false,
    push: null,
    secretsDir: "secrets",
    out: defaults.out,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined || v.startsWith("--")) throw new Error(`${a} needs a value`);
      return v;
    };
    try {
      if (a === "--include-production") options.includeProduction = true;
      else if (a === "--push") {
        const v = value();
        if (v !== "staging" && v !== "production")
          return { mode: "error", message: `--push must be staging or production, not "${v}"` };
        options.push = v;
      } else if (a === "--secrets-dir") options.secretsDir = value();
      else if (a === "--out") options.out = value();
      else return { mode: "error", message: `unknown argument "${a}" (see --help)` };
    } catch (e) {
      return { mode: "error", message: (e as Error).message };
    }
  }
  if (options.push === "production" && !options.includeProduction)
    return {
      mode: "error",
      message:
        "--push production reads its token from the production key file: add --include-production",
    };
  return { mode: "run", options };
}

// ---- Dependencies -----------------------------------------------------------------------------

export type Deps = CurlDeps & {
  /** The key file's variables, or `null` when it doesn't exist. Every key file goes through here. */
  readVars(path: string): Record<string, string> | null;
  now(): Date;
  out(line: string): void;
  appendFile(path: string, text: string): void;
  writeFile(path: string, text: string): void;
  exists(path: string): boolean;
  mkdir(path: string): void;
};

export const realDeps: Deps = {
  runner: defaultCurlRunner,
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  readVars: (path) => (existsSync(path) ? parseEnvFile(path) : null),
  now: () => new Date(),
  out: (line) => console.log(line),
  appendFile: (path, text) => appendFileSync(path, text, "utf8"),
  writeFile: (path, text) => writeFileSync(path, text, "utf8"),
  exists: existsSync,
  mkdir: (path) => mkdirSync(path, { recursive: true }),
};

// ---- Keys and projects ------------------------------------------------------------------------

export type Project = { varName: string; projectId: string; key: string };

export type KeySet = {
  projects: Project[];
  /** `NEON_PROJECT_ID_<NAME>` variables that were missing, so their keys were skipped. */
  missingIds: string[];
  /** Every secret value read, for redaction. */
  secrets: string[];
  /** The ingest tokens found, by target. */
  pushTokens: Partial<Record<PushTarget, string>>;
};

export function loadKeys(deps: Deps, options: Options): KeySet {
  const files = [join(options.secretsDir, STAGING_VARS)];
  if (options.includeProduction) files.push(join(options.secretsDir, PRODUCTION_VARS));
  const set: KeySet = { projects: [], missingIds: [], secrets: [], pushTokens: {} };
  for (const file of files) {
    const vars = deps.readVars(file);
    if (vars === null) {
      deps.out(`no key file at ${file}`);
      continue;
    }
    for (const [target, name] of Object.entries(PUSH_TOKEN_KEY) as [PushTarget, string][]) {
      if (vars[name]) {
        set.pushTokens[target] = vars[name];
        set.secrets.push(vars[name]);
      }
    }
    for (const [varName, key] of Object.entries(vars)) {
      if (!varName.startsWith(KEY_PREFIX) || !key) continue;
      set.secrets.push(key);
      const suffix = varName.slice(KEY_PREFIX.length);
      const projectId = vars[ID_PREFIX + suffix] || DEFAULT_PROJECT_IDS[suffix];
      if (!projectId) {
        set.missingIds.push(ID_PREFIX + suffix);
        continue;
      }
      set.projects.push({ varName, projectId, key });
    }
  }
  return set;
}

export function redact(text: string, secrets: string[]): string {
  let out = text.replace(/napi_[A-Za-z0-9]+/g, "***");
  for (const s of secrets) if (s) out = out.split(s).join("***");
  return out;
}

// ---- Neon -------------------------------------------------------------------------------------

export class RefusedError extends Error {}

export async function neon(
  deps: Deps,
  key: string,
  method: HttpMethod,
  path: string,
): Promise<unknown> {
  if (!ALLOWED_NEON_REQUESTS.some((r) => r.method === method && r.path.test(path)))
    throw new RefusedError(`refusing a Neon request outside the allowed set: ${method} ${path}`);
  const r = await curlJson(deps, { method, url: `${NEON_API}${path}`, token: key });
  if (r.status < 200 || r.status >= 300) {
    const msg = (r.json as { message?: string } | null)?.message ?? r.text.slice(0, 200);
    throw new Error(`Neon ${method} ${path} failed (HTTP ${r.status}): ${redact(msg, [key])}`);
  }
  return r.json;
}

type NeonProject = {
  name?: string;
  consumption_period_start?: string;
  compute_time_seconds?: number;
  active_time_seconds?: number;
};
type NeonEndpoint = {
  autoscaling_limit_min_cu?: number;
  autoscaling_limit_max_cu?: number;
  suspend_timeout_seconds?: number;
};

function milliCu(cu: number | undefined): number {
  return Math.round((cu ?? 0) * 1000);
}

/** R5: one snapshot from Neon's project and endpoints responses. */
export function toSnapshot(
  projectId: string,
  project: NeonProject,
  endpoints: NeonEndpoint[],
  now: Date,
): NeonUsageSnapshotWire {
  if (!project.consumption_period_start)
    throw new Error(`Neon gave no billing period for ${projectId}`);
  return {
    snapshotAt: now.toISOString(),
    name: project.name || projectId,
    projectId,
    periodStart: new Date(project.consumption_period_start).toISOString(),
    computeCuSeconds: Math.max(0, Math.round(project.compute_time_seconds ?? 0)),
    activeSeconds: Math.max(0, Math.round(project.active_time_seconds ?? 0)),
    endpointCount: endpoints.length,
    minCuMilli: endpoints.length
      ? Math.min(...endpoints.map((e) => milliCu(e.autoscaling_limit_min_cu)))
      : 0,
    maxCuMilli: endpoints.length
      ? Math.max(...endpoints.map((e) => milliCu(e.autoscaling_limit_max_cu)))
      : 0,
    // Neon reports 0 for "the plan's default" (5 minutes on Launch).
    suspendTimeoutSeconds: endpoints.length
      ? Math.max(...endpoints.map((e) => e.suspend_timeout_seconds ?? 0))
      : 0,
  };
}

async function readProject(deps: Deps, p: Project, now: Date): Promise<NeonUsageSnapshotWire> {
  const project = (
    (await neon(deps, p.key, "GET", `/projects/${p.projectId}`)) as {
      project?: NeonProject;
    } | null
  )?.project;
  const endpoints =
    (
      (await neon(deps, p.key, "GET", `/projects/${p.projectId}/endpoints`)) as {
        endpoints?: NeonEndpoint[];
      } | null
    )?.endpoints ?? [];
  if (!project) throw new Error(`Neon gave no project for ${p.projectId}`);
  return toSnapshot(p.projectId, project, endpoints, now);
}

// ---- Output -----------------------------------------------------------------------------------

function csvField(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function csvRows(snapshots: NeonUsageSnapshotWire[]): string {
  return snapshots.map((s) => CSV_COLUMNS.map((c) => csvField(s[c])).join(",") + "\n").join("");
}

function writeOutputs(deps: Deps, out: string, snapshots: NeonUsageSnapshotWire[]): void {
  deps.mkdir(out);
  const csv = join(out, "usage.csv");
  if (!deps.exists(csv)) deps.appendFile(csv, CSV_COLUMNS.join(",") + "\n");
  deps.appendFile(csv, csvRows(snapshots));
  deps.writeFile(join(out, "last-push.json"), JSON.stringify({ snapshots }, null, 2) + "\n");
}

// ---- Run --------------------------------------------------------------------------------------

export async function run(argv: string[], deps: Deps): Promise<number> {
  const parsed = parseArgs(argv, { out: defaultOutDir() });
  if (parsed.mode === "help") {
    deps.out(USAGE);
    return 0;
  }
  if (parsed.mode === "error") {
    deps.out(parsed.message);
    return 2;
  }
  const { options } = parsed;
  const keys = loadKeys(deps, options);
  for (const name of keys.missingIds) deps.out(`skipped a key: ${name} is not set beside it`);

  const now = deps.now();
  const snapshots: NeonUsageSnapshotWire[] = [];
  for (const p of keys.projects) {
    try {
      snapshots.push(await readProject(deps, p, now));
    } catch (e) {
      const why = e instanceof TransportError ? e.message : (e as Error).message;
      deps.out(`could not read ${p.varName} (${p.projectId}): ${redact(why, keys.secrets)}`);
    }
  }
  if (snapshots.length === 0) {
    deps.out("no project could be read; nothing recorded");
    return 1;
  }

  writeOutputs(deps, options.out, snapshots);
  for (const s of snapshots) {
    const cuHours = (s.computeCuSeconds / 3600).toFixed(2);
    const awake = (s.activeSeconds / 3600).toFixed(1);
    deps.out(
      `${s.name} (${s.projectId}): ${cuHours} CU-h, ${awake} h awake since ${s.periodStart.slice(0, 10)}; ${s.minCuMilli / 1000}-${s.maxCuMilli / 1000} CU`,
    );
  }
  deps.out(`recorded ${snapshots.length} snapshot(s) in ${join(options.out, "usage.csv")}`);

  if (options.push === null) return 0;
  const token = keys.pushTokens[options.push];
  if (!token) {
    deps.out(`cannot push: ${PUSH_TOKEN_KEY[options.push]} is not set in the key file`);
    return 1;
  }
  try {
    const r = await curlJson(deps, {
      method: "POST",
      url: `https://${PUSH_HOSTS[options.push]}${PUSH_PATH}`,
      token,
      tokenHeader: PUSH_TOKEN_HEADER,
      body: { snapshots },
      // A POST that may have arrived is not re-sent blind; a re-sent push is harmless anyway.
      retry: "before-send",
    });
    if (r.status !== 200) {
      deps.out(
        `push to ${options.push} failed (HTTP ${r.status}): ${redact(r.text.slice(0, 300), keys.secrets)}`,
      );
      return 1;
    }
    const result = r.json as { written?: number; skipped?: number } | null;
    deps.out(
      `pushed to ${PUSH_HOSTS[options.push]}: written ${result?.written ?? "?"}, skipped ${result?.skipped ?? "?"}`,
    );
    return 0;
  } catch (e) {
    deps.out(`push to ${options.push} failed: ${redact((e as Error).message, keys.secrets)}`);
    return 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  run(process.argv.slice(2), realDeps).then(
    (code) => process.exit(code),
    (e) => {
      console.error(redact(String(e), []));
      process.exit(1);
    },
  );
}
