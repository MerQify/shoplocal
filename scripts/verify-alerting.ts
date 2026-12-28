/**
 * #437 R17, R18 — rehearse alerts on STAGING, so the alert emails can be seen arriving.
 *
 *   npx tsx scripts/verify-alerting.ts --env-file secrets/merqify-staging.vars                 # dry run
 *   npx tsx scripts/verify-alerting.ts --env-file secrets/merqify-staging.vars --apply         # R17
 *   npx tsx scripts/verify-alerting.ts --env-file secrets/merqify-staging.vars --cleanup       # R17 tidy
 *   npx tsx scripts/verify-alerting.ts --env-file secrets/merqify-staging.vars --site-down     # R18
 *   npx tsx scripts/verify-alerting.ts --env-file secrets/merqify-staging.vars --site-restore  # R18 undo
 *
 * `--apply` computes the current error-rate threshold with the same function the route uses, writes
 * the `error-events:last-at` marker to the environment's JOB_SIGNALS namespace (so the scheduler's
 * next 15-minute tick opens its alert check), then inserts exactly that many `ErrorEvent` rows tagged
 * `verify-437`. The marker goes first: if it cannot be written, nothing would check the rows, so the
 * script stops before inserting any. `--cleanup` deletes exactly the tagged rows.
 *
 * `--site-down` points the deployed staging scheduler's first probe URL at a 404 path through the
 * Workers settings API; `--site-restore` puts the committed `ALERT_PROBE_URLS` back. Every other
 * binding is sent back unchanged and secrets as `inherit`, and the settings are read back afterwards.
 *
 * WHY CURL, NOT WRANGLER: from the dev machine wrangler's bundled `undici` fetch to
 * `api.cloudflare.com` fails while curl gets through (`query-worker-logs.ts` header). The transport is
 * that script's: the token goes on curl's stdin, never in its arguments, and is never printed.
 * Credentials (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`) come from the env file only.
 *
 * REFUSES PRODUCTION: only the `staging` and `afc-staging` sections of the scheduler config can be
 * named, and the env file's database host is compared with every host named by the production var
 * files. If no production file can be read, nothing can be compared, so it refuses too. Node scripts
 * use the bare `@prisma/client` (no WASM).
 */

import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import { ERROR_BASELINE_MS, errorRateThreshold } from "@/lib/alert-checks";
import { ERROR_EVENTS_LAST_AT_KEY } from "@/lib/job-signal-keys";
import { parseEnvFile } from "./lib/env-file";
import { HOST_KEYS, normalizeHost } from "./lib/protected-hosts";
import { curlWithRetry, defaultCurlRunner, type CurlRunner } from "./query-worker-logs";

const TAG = "verify-437";
const TAG_PATH = "/verify-437";
export const SITE_DOWN_PATH = "/api/health/live-verify-437";
const API = "https://api.cloudflare.com/client/v4";
const PRODUCTION_VAR_FILES = [
  "secrets/merqify-production.vars",
  "secrets/afc-production.vars",
  "secrets/production.vars",
];
const ALLOWED_ENVS = ["staging", "afc-staging"];
const SECRET_TYPES = new Set(["secret_text", "secret_key"]);

function fail(message: string): never {
  console.error(`verify-alerting: ${message}`);
  process.exit(1);
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

// ---- Committed config (pure) ------------------------------------------------------------------

/** The body of one `[header]` table in a TOML text, up to the next table header. */
function tomlTable(toml: string, header: string): string | null {
  const at = toml.indexOf(`${header}\n`);
  return at === -1 ? null : toml.slice(at + header.length).split(/^\[/m)[0];
}

function tomlString(block: string | null, key: string): string | undefined {
  return block === null ? undefined : new RegExp(`^${key} = "([^"]*)"$`, "m").exec(block)?.[1];
}

export type Target = { workerName: string; namespaceId: string; probeUrls: string };

/** The staging scheduler one env names, from its committed config. Throws for anything else. */
export function stagingTarget(toml: string, env: string): Target {
  if (!ALLOWED_ENVS.includes(env))
    throw new Error(`--env ${env} refused: only ${ALLOWED_ENVS.join(", ")}`);
  const workerName = tomlString(tomlTable(toml, `[env.${env}]`), "name");
  const namespaceId = tomlString(tomlTable(toml, `[[env.${env}.kv_namespaces]]`), "id");
  const probeUrls = tomlString(tomlTable(toml, `[env.${env}.vars]`), "ALERT_PROBE_URLS");
  if (!workerName?.endsWith("-staging")) throw new Error(`[env.${env}] names no staging Worker`);
  if (!namespaceId || !/^[0-9a-f]{32}$/.test(namespaceId))
    throw new Error(`[[env.${env}.kv_namespaces]] has no namespace id`);
  if (!probeUrls) throw new Error(`[env.${env}.vars] has no ALERT_PROBE_URLS`);
  return { workerName, namespaceId, probeUrls };
}

/** R18: the committed list with its first URL's path replaced by the 404 path. */
export function siteDownUrls(committed: string): string {
  const [first, ...rest] = committed.split(",");
  const url = new URL(first.trim());
  url.pathname = SITE_DOWN_PATH;
  return [url.href, ...rest].join(",");
}

// ---- Bindings (pure) --------------------------------------------------------------------------

export type Binding = { name: string; type: string; [key: string]: unknown };

/**
 * The binding list to PATCH: every deployed binding unchanged except `ALERT_PROBE_URLS`, and each
 * secret as `inherit` (the API never returns a secret's value, so sending it back is impossible).
 */
export function patchedBindings(deployed: Binding[], probeUrls: string): Binding[] {
  if (!deployed.some((b) => b.name === "ALERT_PROBE_URLS" && b.type === "plain_text"))
    throw new Error("the deployed Worker has no plain-text ALERT_PROBE_URLS binding");
  return deployed.map((b) => {
    if (b.name === "ALERT_PROBE_URLS") return { ...b, text: probeUrls };
    if (SECRET_TYPES.has(b.type)) return { name: b.name, type: "inherit" };
    return b;
  });
}

/** The deployed `ALERT_PROBE_URLS`, or undefined. */
export function deployedProbeUrls(bindings: Binding[]): string | undefined {
  const b = bindings.find((x) => x.name === "ALERT_PROBE_URLS");
  return typeof b?.text === "string" ? b.text : undefined;
}

/** After a PATCH: null when it took, otherwise what is wrong. */
export function readBackProblem(
  before: Binding[],
  after: Binding[],
  expected: string,
): string | null {
  const names = new Set(after.map((b) => b.name));
  const missing = before.map((b) => b.name).filter((n) => !names.has(n));
  if (missing.length > 0) return `bindings missing after the change: ${missing.join(", ")}`;
  const now = deployedProbeUrls(after);
  if (now !== expected) return `ALERT_PROBE_URLS is ${now ?? "unset"}, expected ${expected}`;
  return null;
}

// ---- Cloudflare calls -------------------------------------------------------------------------

export type Creds = { token: string; accountId: string };
export type Deps = { runner: CurlRunner; sleep: (ms: number) => Promise<void> };

const defaultDeps: Deps = {
  runner: defaultCurlRunner,
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
};

function cfResult(raw: string): unknown {
  let json: { success?: boolean; errors?: { code?: number; message?: string }[]; result?: unknown };
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error("Cloudflare API response was not JSON");
  }
  if (json.success !== true) {
    const why = (json.errors ?? []).map((e) => `${e.code ?? "?"} ${e.message ?? ""}`).join("; ");
    throw new Error(`Cloudflare API error: ${why || "unknown"}`);
  }
  return json.result;
}

async function call(deps: Deps, creds: Creds, args: string[]): Promise<unknown> {
  const io = {
    out: () => {},
    err: () => {},
    sleep: deps.sleep,
    now: Date.now,
    readFile: () => null,
    marker: () => "",
  };
  return cfResult(await curlWithRetry({ runner: deps.runner, io }, args, creds.token));
}

/** R17: write one JOB_SIGNALS key through the KV REST API. */
export async function kvPut(
  deps: Deps,
  creds: Creds,
  namespaceId: string,
  key: string,
  value: string,
) {
  await call(deps, creds, [
    "-X",
    "PUT",
    "--data-binary",
    value,
    `${API}/accounts/${creds.accountId}/storage/kv/namespaces/${namespaceId}/values/${encodeURIComponent(key)}`,
  ]);
}

function settingsUrl(creds: Creds, workerName: string): string {
  return `${API}/accounts/${creds.accountId}/workers/scripts/${workerName}/settings`;
}

async function readBindings(deps: Deps, creds: Creds, workerName: string): Promise<Binding[]> {
  const result = (await call(deps, creds, [settingsUrl(creds, workerName)])) as {
    bindings?: Binding[];
  };
  if (!Array.isArray(result?.bindings)) throw new Error(`no bindings returned for ${workerName}`);
  return result.bindings;
}

/**
 * R18: set the deployed `ALERT_PROBE_URLS` to `mode`'s value and read it back. `writeSettings`
 * writes the multipart part to a file (curl reads it with `-F settings=@file`), injected for tests.
 */
export async function siteRehearsal(
  deps: Deps,
  creds: Creds,
  target: Target,
  mode: "site-down" | "site-restore",
  writeSettings: (json: string) => { path: string; remove: () => void } = tempFile,
): Promise<string> {
  const before = await readBindings(deps, creds, target.workerName);
  const deployed = deployedProbeUrls(before);
  if (mode === "site-down" && deployed !== target.probeUrls)
    throw new Error(
      `deployed ALERT_PROBE_URLS (${deployed ?? "unset"}) is not the committed value; run --site-restore first`,
    );
  const wanted = mode === "site-down" ? siteDownUrls(target.probeUrls) : target.probeUrls;
  const file = writeSettings(JSON.stringify({ bindings: patchedBindings(before, wanted) }));
  try {
    await call(deps, creds, [
      "-X",
      "PATCH",
      "-F",
      `settings=@${file.path};type=application/json`,
      settingsUrl(creds, target.workerName),
    ]);
  } finally {
    file.remove();
  }
  const problem = readBackProblem(
    before,
    await readBindings(deps, creds, target.workerName),
    wanted,
  );
  if (problem) throw new Error(problem);
  return wanted;
}

function tempFile(json: string) {
  const path = join(tmpdir(), `verify-437-settings-${process.pid}.json`);
  writeFileSync(path, json, "utf8");
  return { path, remove: () => rmSync(path, { force: true }) };
}

// ---- Production refusal -----------------------------------------------------------------------

/**
 * Every host named by the production var files. They are looked for beside the given env file (the
 * same `secrets/` folder), so the check works from a worktree, where `secrets/` is not checked out.
 */
function productionHosts(envFile: string): Set<string> {
  const hosts = new Set<string>();
  let read = 0;
  for (const file of PRODUCTION_VAR_FILES.map((f) => join(dirname(envFile), basename(f)))) {
    if (!existsSync(file)) continue;
    read += 1;
    const vars = parseEnvFile(file);
    for (const key of HOST_KEYS) {
      const host = vars[key] ? normalizeHost(vars[key]) : null;
      if (host) hosts.add(host);
    }
  }
  if (read === 0) fail("no production var file could be read, so the target cannot be checked");
  return hosts;
}

function credentials(vars: Record<string, string>, envFile: string): Creds {
  const token = vars.CLOUDFLARE_API_TOKEN?.trim();
  const accountId = vars.CLOUDFLARE_ACCOUNT_ID?.trim();
  if (!token || !accountId) fail(`${envFile} needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID`);
  return { token, accountId };
}

// ---- Main -------------------------------------------------------------------------------------

async function main() {
  const envFile = arg("--env-file");
  const env = arg("--env") ?? "staging";
  const modes = ["--apply", "--cleanup", "--site-down", "--site-restore"].filter((m) =>
    process.argv.includes(m),
  );
  if (!envFile) fail("--env-file <file> is required");
  if (!existsSync(envFile)) fail(`${envFile} does not exist`);
  if (modes.length > 1) fail(`pass one of ${modes.join(", ")}, not several`);
  const mode = modes[0]?.slice(2);

  let target: Target;
  try {
    target = stagingTarget(readFileSync("workers/scheduler/wrangler.toml", "utf8"), env);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
  const vars = parseEnvFile(envFile);
  console.log(`env file: ${envFile}`);
  console.log(`scheduler: ${target.workerName} (${env})`);

  if (mode === "site-down" || mode === "site-restore") {
    const urls = await siteRehearsal(defaultDeps, credentials(vars, envFile), target, mode);
    console.log(`ALERT_PROBE_URLS now: ${urls}`);
    console.log(
      mode === "site-down"
        ? "expect one [ALERT] [STAGING] site down email within 12 minutes; then --site-restore."
        : "expect one [RESOLVED] [STAGING] site down email within 12 minutes.",
    );
    return;
  }

  const url = vars.DIRECT_URL ?? vars.DATABASE_URL ?? vars.AFC_DIRECT_URL ?? vars.AFC_DATABASE_URL;
  if (!url) fail(`${envFile} defines no database URL`);
  const host = normalizeHost(url);
  if (!host) fail(`${envFile}'s database URL has no host`);
  if (productionHosts(envFile).has(host)) fail(`${host} is a PRODUCTION database host; refused`);
  console.log(`database: ${host}`);

  const prisma = new PrismaClient({ adapter: new PrismaNeon({ connectionString: url }) });
  try {
    if (mode === "cleanup") {
      const { count } = await prisma.errorEvent.deleteMany({
        where: { message: TAG, path: TAG_PATH },
      });
      console.log(`deleted ${count} ErrorEvent rows`);
      return;
    }

    const baseline = await prisma.errorEvent.count({
      where: { createdAt: { gte: new Date(Date.now() - ERROR_BASELINE_MS) } },
    });
    const { threshold, baselinePer15m } = errorRateThreshold(baseline);
    console.log(`7-day errors: ${baseline} (baseline ${baselinePer15m.toFixed(2)} per 15 minutes)`);
    console.log(`threshold: ${threshold}`);
    console.log(
      `plan (--apply): write ${ERROR_EVENTS_LAST_AT_KEY} to namespace ${target.namespaceId}, insert ${threshold} rows`,
    );
    console.log(`plan (--site-down): ALERT_PROBE_URLS = ${siteDownUrls(target.probeUrls)}`);
    console.log(`plan (--site-restore): ALERT_PROBE_URLS = ${target.probeUrls}`);

    if (mode !== "apply") {
      console.log("dry run: nothing written. Add --apply to rehearse.");
      return;
    }

    const creds = credentials(vars, envFile);
    const now = new Date().toISOString();
    try {
      await kvPut(defaultDeps, creds, target.namespaceId, ERROR_EVENTS_LAST_AT_KEY, now);
    } catch (error) {
      fail(
        `writing ${ERROR_EVENTS_LAST_AT_KEY} failed (${error instanceof Error ? error.message : error}); no rows inserted`,
      );
    }

    const { count } = await prisma.errorEvent.createMany({
      data: Array.from({ length: threshold }, () => ({
        message: TAG,
        path: TAG_PATH,
        method: "GET",
        routerKind: "App Router",
        routeType: "route",
      })),
    });
    console.log(`inserted ${count} ErrorEvent rows at ${now}`);
    console.log("expect one [ALERT] [STAGING] error rate email within 20 minutes; then --cleanup.");
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
}
