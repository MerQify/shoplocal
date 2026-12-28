/**
 * #437 R17 — rehearse an error-rate breach on STAGING, so the alert email can be seen arriving.
 *
 *   npx tsx scripts/verify-alerting.ts --env-file secrets/merqify-staging.vars            # dry run
 *   npx tsx scripts/verify-alerting.ts --env-file secrets/merqify-staging.vars --apply    # rehearse
 *   npx tsx scripts/verify-alerting.ts --env-file secrets/merqify-staging.vars --cleanup  # tidy up
 *
 * `--apply` computes the current error-rate threshold with the same function the route uses, writes
 * the `error-events:last-at` marker to the environment's JOB_SIGNALS namespace (so the scheduler's
 * next 15-minute tick opens its alert check), then inserts exactly that many `ErrorEvent` rows tagged
 * `verify-437`. The marker goes first: if it cannot be written, nothing would check the rows, so the
 * script stops before inserting any. `--cleanup` deletes exactly the tagged rows.
 *
 * REFUSES A PRODUCTION DATABASE: the env file's database host is compared with every host named by
 * the production var files, and a production `--env` is refused outright. If no production file can
 * be read, nothing can be compared, so it refuses too. The KV write needs a local `wrangler login` to
 * the MerQify Cloudflare account. Node scripts use the bare `@prisma/client` (no WASM).
 */

import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { basename, dirname, join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import { ERROR_BASELINE_MS, errorRateThreshold } from "@/lib/alert-checks";
import { ERROR_EVENTS_LAST_AT_KEY } from "@/lib/job-signal-keys";
import { parseEnvFile } from "./lib/env-file";
import { HOST_KEYS, normalizeHost } from "./lib/protected-hosts";

const TAG = "verify-437";
const TAG_PATH = "/verify-437";
const PRODUCTION_VAR_FILES = [
  "secrets/merqify-production.vars",
  "secrets/afc-production.vars",
  "secrets/production.vars",
];
const ALLOWED_ENVS = ["staging", "afc-staging"];

function fail(message: string): never {
  console.error(`verify-alerting: ${message}`);
  process.exit(1);
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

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

/** The JOB_SIGNALS namespace id for one scheduler environment, from its committed config. */
function namespaceId(env: string): string {
  const toml = readFileSync("workers/scheduler/wrangler.toml", "utf8");
  const header = `[[env.${env}.kv_namespaces]]`;
  const at = toml.indexOf(header);
  if (at === -1) fail(`workers/scheduler/wrangler.toml has no ${header}`);
  const id = /^id = "([0-9a-f]{32})"$/m.exec(toml.slice(at).split(/^\[(?!\[env)/m)[0])?.[1];
  if (!id) fail(`no namespace id under ${header}`);
  return id;
}

async function main() {
  const envFile = arg("--env-file");
  const env = arg("--env") ?? "staging";
  const apply = process.argv.includes("--apply");
  const cleanup = process.argv.includes("--cleanup");
  if (!envFile) fail("--env-file <file> is required");
  if (!existsSync(envFile)) fail(`${envFile} does not exist`);
  if (!ALLOWED_ENVS.includes(env)) fail(`--env ${env} refused: only ${ALLOWED_ENVS.join(", ")}`);
  if (apply && cleanup) fail("pass --apply or --cleanup, not both");

  const vars = parseEnvFile(envFile);
  const url = vars.DIRECT_URL ?? vars.DATABASE_URL ?? vars.AFC_DIRECT_URL ?? vars.AFC_DATABASE_URL;
  if (!url) fail(`${envFile} defines no database URL`);
  const host = normalizeHost(url);
  if (!host) fail(`${envFile}'s database URL has no host`);
  if (productionHosts(envFile).has(host)) fail(`${host} is a PRODUCTION database host; refused`);

  console.log(`env file: ${envFile}`);
  console.log(`database: ${host}`);
  console.log(`scheduler environment: ${env}`);

  const prisma = new PrismaClient({ adapter: new PrismaNeon({ connectionString: url }) });
  try {
    if (cleanup) {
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
    const id = namespaceId(env);
    console.log(`7-day errors: ${baseline} (baseline ${baselinePer15m.toFixed(2)} per 15 minutes)`);
    console.log(`threshold: ${threshold}`);
    console.log(
      `plan: write ${ERROR_EVENTS_LAST_AT_KEY} to namespace ${id}, insert ${threshold} rows`,
    );

    if (!apply) {
      console.log("dry run: nothing written. Add --apply to rehearse.");
      return;
    }

    const now = new Date().toISOString();
    const put = spawnSync(
      "npx",
      [
        "wrangler",
        "kv",
        "key",
        "put",
        "--namespace-id",
        id,
        "--remote",
        ERROR_EVENTS_LAST_AT_KEY,
        now,
      ],
      { stdio: "inherit", shell: process.platform === "win32" },
    );
    if (put.status !== 0) fail(`writing ${ERROR_EVENTS_LAST_AT_KEY} failed; no rows inserted`);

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

main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
