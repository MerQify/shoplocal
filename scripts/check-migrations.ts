/**
 * Add-only migration check (#1932). Runs in `quality.yml`, so pull requests and both deploy
 * workflows run it.
 *
 *   npm run migrations:check      check every migration against the rules and the baseline
 *   npm run migrations:baseline   rewrite scripts/migration-baseline.json from the folders on disk
 *
 * The baseline lists the migrations that were already applied when this check arrived, with a
 * hash of each. Those are history: they are never re-judged, but editing or deleting one fails
 * (`migrate deploy` never rechecks checksums — #895, #1482). Every migration NOT in the baseline
 * is checked on every run, which is why the answer is the same on a pull request, on a push to
 * `main` (no base ref) and locally. Never add a new migration to the baseline to get it past the
 * check: a destructive migration carries `-- approved-destructive: #NNN <reason>` instead, and the
 * owner approves it on that issue.
 *
 * Exits 1 on any unapproved finding, any edited or missing baseline migration, a migration folder
 * without `migration.sql`, or an empty migrations directory, so a wrong path cannot pass vacuously.
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  RULE_ADVICE,
  findDestructiveStatements,
  hashMigration,
  parseApproval,
  trigramIndexNames,
} from "./migration-safety";

const MIGRATIONS_DIR = "prisma/migrations";
const BASELINE_FILE = "scripts/migration-baseline.json";

interface BaselineEntry {
  name: string;
  sha256: string;
}

interface Baseline {
  note: string;
  migrations: BaselineEntry[];
}

const BASELINE_NOTE =
  "Migrations applied before the add-only check (#1932). Never re-judged; editing or deleting one fails. Do not add new migrations here: use an approved-destructive header instead.";

function listMigrations(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((name) => statSync(join(MIGRATIONS_DIR, name)).isDirectory())
    .sort();
}

function sqlPath(name: string): string {
  return `${MIGRATIONS_DIR}/${name}/migration.sql`;
}

function short(statement: string): string {
  return statement.length > 120 ? `${statement.slice(0, 117)}...` : statement;
}

function writeBaseline(names: string[]): number {
  const baseline: Baseline = {
    note: BASELINE_NOTE,
    migrations: names.map((name) => ({
      name,
      sha256: hashMigration(readFileSync(sqlPath(name), "utf8")),
    })),
  };
  writeFileSync(BASELINE_FILE, `${JSON.stringify(baseline, null, 2)}\n`);
  console.log(`migrations:baseline: wrote ${names.length} migration(s) to ${BASELINE_FILE}.`);
  console.log(
    "Adding a new migration to the baseline exempts it from the add-only check. Only do that with the owner's approval.",
  );
  return 0;
}

function main(): number {
  let names: string[];
  try {
    names = listMigrations();
  } catch (error) {
    console.error(
      `::error::migrations:check: cannot read ${MIGRATIONS_DIR}: ${(error as Error).message}`,
    );
    return 1;
  }
  if (names.length === 0) {
    console.error(`::error::migrations:check: no migration folders under ${MIGRATIONS_DIR}`);
    return 1;
  }

  let failures = 0;
  const sql = new Map<string, string>();
  for (const name of names) {
    if (!existsSync(sqlPath(name))) {
      console.error(
        `::error file=${MIGRATIONS_DIR}/${name}::migration folder ${name} has no migration.sql`,
      );
      failures++;
      continue;
    }
    sql.set(name, readFileSync(sqlPath(name), "utf8"));
  }

  if (process.argv.includes("--write-baseline")) {
    return failures > 0 ? 1 : writeBaseline([...sql.keys()]);
  }

  const baseline = JSON.parse(readFileSync(BASELINE_FILE, "utf8")) as Baseline;
  const baselined = new Map(baseline.migrations.map((entry) => [entry.name, entry.sha256]));

  let unchanged = 0;
  for (const [name, expected] of baselined) {
    const text = sql.get(name);
    if (text !== undefined && hashMigration(text) === expected) {
      unchanged++;
    } else if (text === undefined) {
      console.error(
        `::error file=${BASELINE_FILE}::applied migration ${name} is missing from ${MIGRATIONS_DIR}. Applied migrations must not be deleted.`,
      );
      failures++;
    } else {
      console.error(
        `::error file=${sqlPath(name)}::applied migration ${name} has been edited. Applied migrations must not be edited: restore it and put the change in a new migration (#895, #1482).`,
      );
      failures++;
    }
  }

  const trigramIndexes = trigramIndexNames(sql.values());
  let checked = 0;
  for (const [name, text] of sql) {
    if (baselined.has(name)) continue;
    checked++;
    const findings = findDestructiveStatements(text, { trigramIndexes });
    if (findings.length === 0) continue;
    const approval = parseApproval(text);
    for (const finding of findings) {
      if (approval) {
        console.log(
          `::notice file=${sqlPath(name)},line=${finding.line}::${finding.rule} allowed by approved-destructive #${approval.issue} (${approval.reason}): ${short(finding.statement)}`,
        );
      } else {
        console.error(
          `::error file=${sqlPath(name)},line=${finding.line}::${finding.rule}: ${short(finding.statement)} — ${RULE_ADVICE[finding.rule]} If the owner has approved it, add '-- approved-destructive: #NNN <reason>' to the file.`,
        );
        failures++;
      }
    }
  }

  console.log(
    `migrations:check: ${unchanged} of ${baselined.size} applied migration(s) verified unchanged, ${checked} newer migration(s) checked, ${failures} problem(s).`,
  );
  return failures > 0 ? 1 : 0;
}

process.exit(main());
