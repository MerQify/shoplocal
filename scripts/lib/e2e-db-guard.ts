/**
 * The guard in front of every database write the staging regression suite makes (#440, R8).
 *
 * `protected-hosts.ts` is the opposite control: it keeps scripts OFF every deployed database,
 * staging included, and says a script that must write to staging should not import it. These
 * scripts must write to staging, so they need a positive proof instead. The host has to be on an
 * explicit allowlist, `E2E_DB_HOSTS`, a variable set by the owner in the GitHub `staging`
 * environment. Proving it isn't production by reading a hostname is the control that has already
 * failed here once (#1134).
 *
 * Locally there is a second check: any production vars file that exists names hosts that are
 * refused even if someone lists them. In CI and in a worktree those files are absent, and the
 * allowlist alone decides.
 *
 * There is deliberately no override. No flag, variable or parameter skips this.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { parseEnvFile } from "./env-file";
import { HOST_KEYS, normalizeHost } from "./protected-hosts";

export const PRODUCTION_VAR_FILES = [
  "secrets/merqify-production.vars",
  "secrets/afc-production.vars",
  "secrets/production.vars",
];

export type GuardResult = { ok: true; host: string } | { ok: false; reason: string };

/** Every host named by the production vars files that exist under `root`. */
export function productionHostsUnder(root: string): Set<string> {
  const hosts = new Set<string>();
  for (const file of PRODUCTION_VAR_FILES.map((f) => join(root, f))) {
    if (!existsSync(file)) continue;
    const vars = parseEnvFile(file);
    for (const key of HOST_KEYS) {
      const host = vars[key] ? normalizeHost(vars[key]) : null;
      if (host) hosts.add(host);
    }
  }
  return hosts;
}

/**
 * Decides whether `url` may be written. `allowList` is the raw `E2E_DB_HOSTS` value. Pure apart
 * from what the caller passes, so every branch is unit-testable.
 */
export function checkE2eDatabase(
  url: string | undefined,
  allowList: string | undefined,
  productionHosts: Set<string>,
): GuardResult {
  if (!url) return { ok: false, reason: "the database URL is empty" };
  const host = normalizeHost(url);
  if (!host) return { ok: false, reason: "the database URL names no host" };
  const allowed = (allowList ?? "")
    .split(",")
    .map((h) => h.trim())
    .filter(Boolean)
    .map((h) => normalizeHost(`x@${h}`))
    .filter((h): h is string => h !== null);
  if (allowed.length === 0) return { ok: false, reason: "E2E_DB_HOSTS is empty" };
  if (productionHosts.has(host)) {
    return { ok: false, reason: `${host} is a production database host` };
  }
  if (!allowed.includes(host)) {
    return { ok: false, reason: `${host} is not in E2E_DB_HOSTS` };
  }
  return { ok: true, host };
}

/** Command-line flag shared by both scripts: `--db-env DIRECT_URL|AFC_DIRECT_URL`. */
export function dbEnvArg(argv: string[]): "DIRECT_URL" | "AFC_DIRECT_URL" {
  const i = argv.indexOf("--db-env");
  const value = i >= 0 ? argv[i + 1] : undefined;
  if (value !== "DIRECT_URL" && value !== "AFC_DIRECT_URL") {
    throw new Error("--db-env must be DIRECT_URL or AFC_DIRECT_URL");
  }
  return value;
}

/**
 * Resolves the target database for a script, or exits before anything is constructed. Runs before
 * any Prisma import is loaded.
 */
export function resolveGuardedDatabase(
  argv: string[],
  env: Record<string, string | undefined>,
  root: string,
): { dbEnv: "DIRECT_URL" | "AFC_DIRECT_URL"; url: string; host: string } {
  const dbEnv = dbEnvArg(argv);
  const url = env[dbEnv];
  const result = checkE2eDatabase(url, env.E2E_DB_HOSTS, productionHostsUnder(root));
  if (!result.ok) throw new Error(`refused: ${result.reason}. Nothing was connected or written.`);
  return { dbEnv, url: url!, host: result.host };
}
