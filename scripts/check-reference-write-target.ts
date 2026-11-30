/**
 * Refuse to migrate or sync the reference database through a read-only URL (#1123).
 *
 *   npx tsx scripts/check-reference-write-target.ts --env-file secrets/merqify-production.vars
 *
 * Runs in `.github/workflows/sync-reference-data.yml` before `ref:migrate`. Without it, a direct
 * URL that names a read replica passes every month in which neither dataset changed — the sync
 * writes nothing — and fails only when real data arrives.
 *
 * Read-only: one `select`. Prints the host, never the URL. `--env-file` is required, so the
 * target is always named rather than inherited from `.env`.
 *
 * Exit 0: a writable primary. Exit 1: anything else, with the reason.
 */
import { neon } from "@neondatabase/serverless";
import { parseEnvFile } from "./lib/env-file";
import { checkReferenceWriteUrl } from "./lib/reference-target";

function argValue(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  return index === -1 ? undefined : process.argv[index + 1];
}

function refuse(message: string): never {
  console.error(`REFUSED — ${message}`);
  process.exit(1);
}

async function main() {
  const envFile = argValue("--env-file");
  if (!envFile) refuse("--env-file <file> is required");

  const url = parseEnvFile(envFile).UK_LOCATION_REF_DIRECT_URL;
  const verdict = checkReferenceWriteUrl(url);
  if (!verdict.ok) refuse(`${verdict.reason} (from ${envFile})`);

  let row: { in_recovery: boolean; read_only: string };
  try {
    const sql = neon(url!.trim());
    [row] = (await sql.query(
      "select pg_is_in_recovery() as in_recovery, current_setting('transaction_read_only') as read_only",
    )) as Array<{ in_recovery: boolean; read_only: string }>;
  } catch (error) {
    refuse(`could not query ${verdict.host}: ${error instanceof Error ? error.message : error}`);
  }

  if (row.in_recovery) {
    refuse(
      `${verdict.host} is a read replica. Point UK_LOCATION_REF_DIRECT_URL at the primary's ` +
        "direct URL (pg_is_in_recovery() returns false) in this environment's secret store.",
    );
  }
  if (row.read_only === "on") {
    refuse(`${verdict.host} opens read-only sessions (transaction_read_only = on)`);
  }
  console.log(`reference write target OK — ${verdict.host} is a writable primary`);
}

main().catch((error) => refuse(error instanceof Error ? error.message : String(error)));
