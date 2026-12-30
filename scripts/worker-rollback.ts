import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseEnvFile } from "./lib/env-file";
import {
  curlJson,
  defaultCurlRunner,
  TransportError,
  type CurlDeps,
  type CurlRunner,
} from "./lib/curl-json";

/**
 * Roll an app Worker back to the previous deployment, or forward to a named version, through
 * Cloudflare's API. Run `npx tsx scripts/worker-rollback.ts --help` for usage (#438).
 *
 * ## Why this exists
 *
 * Before #438 there was no rollback procedure. `wrangler rollback` is the obvious tool, but
 * `wrangler` cannot reach the Cloudflare API from the owner's machine (Node's `fetch` is reset,
 * `scripts/lib/curl-json.ts`). This script does the same thing over `curl`, and then proves that
 * it worked: it polls the Worker's `/api/health` until `commit` shows the version it deployed.
 *
 * ## "Previous" means the previous DEPLOYMENT
 *
 * A Worker keeps every uploaded version, but only a deployment decides what serves traffic. The
 * rollback target is the version that the deployment before the current one served at 100%. It is
 * NOT the second-newest version, because an upload that never deployed would be a version nobody
 * ever ran.
 *
 * ## Which Workers
 *
 * Only the four app Workers in `WORKERS` are accepted, each tied to one vars file and one health
 * URL. There is no flag, variable or argument that adds another or changes a pairing. The
 * production pairs exist so that the runbook's production steps use this same tool, from the
 * owner's own terminal only (`operator-runbook.md`, "Rollback and restore (#438)").
 *
 * ## Credentials
 *
 * `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are read only from the Worker's paired vars
 * file, never from `process.env`, so a variable exported by another session can't redirect it. The
 * token goes to `curl` on stdin and is never printed.
 *
 * ## Writes
 *
 * `--status` only reads. `--rollback` and `--forward` each send exactly one POST, which creates a
 * deployment of one version at 100%. That POST is retried only when curl never sent it (`retry: "before-send"`); after any other transport failure,
 * the script re-reads the deployments to see whether it landed. `force=true` is sent because
 * Cloudflare refuses a rollback across a secret change without it, and a rollback in an incident
 * must not stall on that. The secret names each version carries are printed by `--status`, so
 * the difference is visible beforehand.
 */

const API = "https://api.cloudflare.com/client/v4";
const TOKEN_KEY = "CLOUDFLARE_API_TOKEN";
const ACCOUNT_KEY = "CLOUDFLARE_ACCOUNT_ID";

export const HEALTH_TIMEOUT_MS = 15 * 60_000;
export const HEALTH_POLL_MS = 10_000;
export const ROLLBACK_MESSAGE = "rollback (#438 script)";
export const FORWARD_MESSAGE = "forward (#438 script)";

export const WORKERS: Readonly<Record<string, { varsFile: string; healthUrl: string }>> =
  Object.freeze({
    "aheed-store-staging": {
      varsFile: "secrets/merqify-staging.vars",
      healthUrl: "https://aheed-staging.merqify.com/api/health",
    },
    "afc-store-staging": {
      varsFile: "secrets/afc-staging.vars",
      healthUrl: "https://staging.aheedfoodcentre.co.uk/api/health",
    },
    "aheed-store-production": {
      varsFile: "secrets/merqify-production.vars",
      healthUrl: "https://aheed.merqify.com/api/health",
    },
    "afc-store-production": {
      varsFile: "secrets/afc-production.vars",
      healthUrl: "https://www.aheedfoodcentre.co.uk/api/health",
    },
  });

const USAGE = `Roll an app Worker back or forward through Cloudflare's API (#438).

Usage:
  npx tsx scripts/worker-rollback.ts --worker <name> --status
  npx tsx scripts/worker-rollback.ts --worker <name> --rollback
  npx tsx scripts/worker-rollback.ts --worker <name> --forward <version-id>

  --status     Read-only. The current and previous deployments, each version's GIT_COMMIT_SHA
               and secret names (never values).
  --rollback   Deploy the previous deployment's version at 100%, then wait for /api/health.
  --forward    Deploy the named version at 100%, then wait for /api/health.

Workers (each reads only its paired vars file):
${Object.entries(WORKERS)
  .map(([name, w]) => `  ${name.padEnd(24)} ${w.varsFile}`)
  .join("\n")}

Production Workers are for the owner's own terminal only.`;

// ---- Arguments --------------------------------------------------------------------------------

export type Parsed =
  | { mode: "help" }
  | { mode: "status" | "rollback"; worker: string }
  | { mode: "forward"; worker: string; versionId: string }
  | { mode: "error"; message: string };

export function parseArgs(argv: string[]): Parsed {
  if (argv.length === 0 || argv.includes("--help") || argv.includes("-h")) return { mode: "help" };
  let worker: string | undefined;
  const modes: { mode: "status" | "rollback" | "forward"; versionId?: string }[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--worker" || a === "--forward") {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith("--"))
        return { mode: "error", message: `${a} needs a value` };
      if (a === "--worker") worker = v;
      else modes.push({ mode: "forward", versionId: v });
      i++;
    } else if (a === "--status") modes.push({ mode: "status" });
    else if (a === "--rollback") modes.push({ mode: "rollback" });
    else return { mode: "error", message: `unknown argument: ${a}` };
  }
  if (!worker) return { mode: "error", message: "--worker <name> is required" };
  if (modes.length !== 1)
    return { mode: "error", message: "give exactly one of --status, --rollback, --forward <id>" };
  if (!Object.hasOwn(WORKERS, worker))
    return {
      mode: "error",
      message: `unknown Worker "${worker}". Allowed: ${Object.keys(WORKERS).join(", ")}`,
    };
  const m = modes[0];
  return m.mode === "forward"
    ? { mode: "forward", worker, versionId: m.versionId! }
    : { mode: m.mode, worker };
}

// ---- Credentials ------------------------------------------------------------------------------

export type Credentials = { token: string; accountId: string };

/** From the Worker's paired vars file only, never `process.env`. */
export function loadCredentials(
  worker: string,
  readVars: (path: string) => Record<string, string> | null,
): { ok: true; creds: Credentials } | { ok: false; message: string } {
  const { varsFile } = WORKERS[worker];
  const vars = readVars(varsFile);
  if (vars === null) return { ok: false, message: `${varsFile} does not exist` };
  for (const key of [TOKEN_KEY, ACCOUNT_KEY])
    if (!vars[key]?.trim())
      return { ok: false, message: `${key} is missing or empty in ${varsFile}` };
  return {
    ok: true,
    creds: { token: vars[TOKEN_KEY].trim(), accountId: vars[ACCOUNT_KEY].trim() },
  };
}

// ---- Cloudflare -------------------------------------------------------------------------------

export class ApiError extends Error {}

export type Deployment = {
  id: string;
  createdOn: string;
  versions: { versionId: string; percentage: number }[];
};
export type VersionInfo = { id: string; number: number; commit: string | null; secrets: string[] };

export type Deps = CurlDeps & {
  out: (line: string) => void;
  err: (line: string) => void;
  now: () => number;
  readVars: (path: string) => Record<string, string> | null;
};

function scriptPath(creds: Credentials, worker: string, rest: string): string {
  return `${API}/accounts/${creds.accountId}/workers/scripts/${worker}${rest}`;
}

async function cfGet(deps: Deps, creds: Credentials, url: string): Promise<unknown> {
  const r = await curlJson(deps, { method: "GET", url, token: creds.token });
  const j = r.json as { success?: boolean; errors?: { message?: string }[]; result?: unknown };
  if (!j || j.success !== true)
    throw new ApiError(
      `Cloudflare GET failed (HTTP ${r.status}): ${(j?.errors ?? []).map((e) => e.message).join("; ")}`,
    );
  return j.result;
}

export async function listDeployments(
  deps: Deps,
  creds: Credentials,
  worker: string,
): Promise<Deployment[]> {
  const result = (await cfGet(deps, creds, scriptPath(creds, worker, "/deployments"))) as {
    deployments?: {
      id: string;
      created_on: string;
      versions: { version_id: string; percentage: number }[];
    }[];
  };
  return (result.deployments ?? [])
    .map((d) => ({
      id: d.id,
      createdOn: d.created_on,
      versions: d.versions.map((v) => ({ versionId: v.version_id, percentage: v.percentage })),
    }))
    .sort((a, b) => b.createdOn.localeCompare(a.createdOn));
}

export async function getVersion(
  deps: Deps,
  creds: Credentials,
  worker: string,
  versionId: string,
): Promise<VersionInfo> {
  const r = (await cfGet(deps, creds, scriptPath(creds, worker, `/versions/${versionId}`))) as {
    id: string;
    number: number;
    resources?: { bindings?: { type: string; name: string; text?: string }[] };
  };
  const bindings = r.resources?.bindings ?? [];
  const sha = bindings.find((b) => b.type === "plain_text" && b.name === "GIT_COMMIT_SHA");
  return {
    id: r.id,
    number: r.number,
    commit: sha?.text ?? null,
    secrets: bindings
      .filter((b) => b.type === "secret_text")
      .map((b) => b.name)
      .sort(),
  };
}

/** The newest 100 versions' ids. A forward target is a version recorded minutes earlier. */
export async function listVersionIds(
  deps: Deps,
  creds: Credentials,
  worker: string,
): Promise<string[]> {
  const r = (await cfGet(deps, creds, scriptPath(creds, worker, "/versions?per_page=100"))) as {
    items?: { id: string }[];
  };
  return (r.items ?? []).map((v) => v.id);
}

// ---- Choosing the target ----------------------------------------------------------------------

export type Choice =
  | { ok: true; current: Deployment; previous: Deployment; targetVersionId: string }
  | { ok: false; message: string };

/** The version the deployment before the current one served at 100% (R6). */
export function chooseRollbackTarget(deployments: Deployment[]): Choice {
  const [current, previous] = deployments;
  if (!current) return { ok: false, message: "the Worker has no deployments" };
  if (!previous) return { ok: false, message: "there is no previous deployment to roll back to" };
  if (previous.versions.length !== 1 || previous.versions[0].percentage !== 100)
    return {
      ok: false,
      message: `the previous deployment ${previous.id} split traffic across ${previous.versions.length} versions; pick one with --forward <version-id>`,
    };
  return { ok: true, current, previous, targetVersionId: previous.versions[0].versionId };
}

// ---- Writing ----------------------------------------------------------------------------------

/** The single write (R6, R7). Never blindly retried: after a transport failure, check whether it landed. */
export async function deployVersion(
  deps: Deps,
  creds: Credentials,
  worker: string,
  versionId: string,
  message: string,
): Promise<void> {
  const url = scriptPath(creds, worker, "/deployments?force=true");
  const body = {
    strategy: "percentage",
    versions: [{ version_id: versionId, percentage: 100 }],
    annotations: { "workers/message": message },
  };
  try {
    const r = await curlJson(deps, {
      method: "POST",
      url,
      token: creds.token,
      body,
      retry: "before-send",
    });
    const j = r.json as { success?: boolean; errors?: { message?: string }[] };
    if (!j || j.success !== true)
      throw new ApiError(
        `Cloudflare refused the deployment (HTTP ${r.status}): ${(j?.errors ?? []).map((e) => e.message).join("; ")}`,
      );
  } catch (e) {
    if (!(e instanceof TransportError)) throw e;
    deps.err(`The deployment POST hit a transport failure; checking whether it landed...`);
    const [now] = await listDeployments(deps, creds, worker);
    const landed =
      now?.versions.length === 1 &&
      now.versions[0].versionId === versionId &&
      now.versions[0].percentage === 100;
    if (!landed) throw e;
    deps.err(`It landed: deployment ${now.id} serves ${versionId} at 100%.`);
  }
}

// ---- Health -----------------------------------------------------------------------------------

/** Polls until `commit` matches and `db.ok` is true, or the timeout passes (R8). */
export async function waitForHealth(
  deps: Deps,
  url: string,
  commit: string,
): Promise<{ ok: true; elapsedMs: number } | { ok: false; last: string }> {
  const start = deps.now();
  let last = "no response yet";
  for (;;) {
    try {
      const r = await curlJson(deps, { method: "GET", url });
      const h = r.json as { commit?: string; db?: { ok?: boolean } } | null;
      last = `HTTP ${r.status}, commit ${h?.commit ?? "?"}, db.ok ${h?.db?.ok ?? "?"}`;
      if (h?.commit === commit && h?.db?.ok === true)
        return { ok: true, elapsedMs: deps.now() - start };
    } catch (e) {
      last = e instanceof Error ? e.message : String(e);
    }
    if (deps.now() - start >= HEALTH_TIMEOUT_MS) return { ok: false, last };
    await deps.sleep(HEALTH_POLL_MS);
  }
}

// ---- Modes ------------------------------------------------------------------------------------

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

function describeVersion(v: VersionInfo): string {
  return `version ${v.id} (#${v.number}), commit ${v.commit ?? "(no GIT_COMMIT_SHA)"}, ${v.secrets.length} secrets: ${v.secrets.join(", ")}`;
}

async function describeDeployment(
  deps: Deps,
  creds: Credentials,
  worker: string,
  label: string,
  d: Deployment,
): Promise<void> {
  deps.out(`${label}: deployment ${d.id}, created ${d.createdOn}`);
  for (const v of d.versions) {
    const info = await getVersion(deps, creds, worker, v.versionId);
    deps.out(`  ${v.percentage}%  ${describeVersion(info)}`);
  }
}

async function status(deps: Deps, creds: Credentials, worker: string): Promise<number> {
  const deployments = await listDeployments(deps, creds, worker);
  deps.out(`Worker ${worker}`);
  if (deployments[0]) await describeDeployment(deps, creds, worker, "Current ", deployments[0]);
  else deps.out("Current : none");
  if (deployments[1]) await describeDeployment(deps, creds, worker, "Previous", deployments[1]);
  else deps.out("Previous: none");
  return 0;
}

async function switchTo(
  deps: Deps,
  creds: Credentials,
  worker: string,
  versionId: string,
  message: string,
  start: number,
): Promise<number> {
  const target = await getVersion(deps, creds, worker, versionId);
  if (!target.commit) {
    deps.err(
      `Version ${versionId} has no GIT_COMMIT_SHA, so health can't confirm it. Nothing deployed.`,
    );
    return 1;
  }
  deps.out(`Deploying ${describeVersion(target)}`);
  await deployVersion(deps, creds, worker, versionId, message);
  const written = deps.now();
  deps.out(
    `Deployment created after ${seconds(written - start)} (script start to write response).`,
  );
  const health = await waitForHealth(deps, WORKERS[worker].healthUrl, target.commit);
  if (!health.ok) {
    deps.err(
      `The deployment was made, but health never confirmed commit ${target.commit} within ${HEALTH_TIMEOUT_MS / 60_000} minutes. Last: ${health.last}`,
    );
    return 1;
  }
  deps.out(
    `Health confirmed commit ${target.commit} with db.ok true after ${seconds(health.elapsedMs)} (write response to health).`,
  );
  deps.out(`Total: ${seconds(deps.now() - start)} from script start.`);
  return 0;
}

async function rollback(deps: Deps, creds: Credentials, worker: string, start: number) {
  const choice = chooseRollbackTarget(await listDeployments(deps, creds, worker));
  if (!choice.ok) {
    deps.err(`Refusing: ${choice.message}. Nothing deployed.`);
    return 1;
  }
  const currentVersion = choice.current.versions[0]?.versionId;
  const [now, then] = await Promise.all([
    currentVersion ? getVersion(deps, creds, worker, currentVersion) : Promise.resolve(null),
    getVersion(deps, creds, worker, choice.targetVersionId),
  ]);
  if (now && now.commit !== null && now.commit === then.commit) {
    deps.err(
      `Refusing: the previous deployment serves the same commit (${then.commit}) as the current one. Nothing deployed.`,
    );
    return 1;
  }
  deps.out(`Starting version: ${currentVersion ?? "(none)"} (commit ${now?.commit ?? "?"})`);
  return switchTo(deps, creds, worker, choice.targetVersionId, ROLLBACK_MESSAGE, start);
}

async function forward(
  deps: Deps,
  creds: Credentials,
  worker: string,
  versionId: string,
  start: number,
) {
  const ids = await listVersionIds(deps, creds, worker);
  if (!ids.includes(versionId)) {
    deps.err(
      `Refusing: version ${versionId} is not one of ${worker}'s versions. Nothing deployed.`,
    );
    return 1;
  }
  return switchTo(deps, creds, worker, versionId, FORWARD_MESSAGE, start);
}

export async function run(argv: string[], deps: Deps): Promise<number> {
  const start = deps.now();
  const parsed = parseArgs(argv);
  if (parsed.mode === "help") {
    deps.out(USAGE);
    return 0;
  }
  if (parsed.mode === "error") {
    deps.err(parsed.message);
    deps.err("Run with --help for usage.");
    return 2;
  }
  const loaded = loadCredentials(parsed.worker, deps.readVars);
  if (!loaded.ok) {
    deps.err(loaded.message);
    return 2;
  }
  try {
    if (parsed.mode === "forward")
      return await forward(deps, loaded.creds, parsed.worker, parsed.versionId, start);
    if (parsed.mode === "status") return await status(deps, loaded.creds, parsed.worker);
    return await rollback(deps, loaded.creds, parsed.worker, start);
  } catch (e) {
    deps.err(e instanceof Error ? e.message : String(e));
    return 1;
  }
}

const defaultDeps: Deps = {
  runner: defaultCurlRunner as CurlRunner,
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  out: (l) => console.log(l),
  err: (l) => console.error(l),
  now: () => Date.now(),
  readVars: (p) => (existsSync(p) ? parseEnvFile(p) : null),
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  run(process.argv.slice(2), defaultDeps).then((code) => process.exit(code));
}
