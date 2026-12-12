import { mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  assertNotDeployedDatabase,
  normalizeHost,
  PROTECTED_VAR_FILES,
  protectedHosts,
  protectedTargets,
} from "../scripts/lib/protected-hosts";

const REPO_ROOT = join(__dirname, "..");

/**
 * #490 — the guard that stops a row-writing script reaching staging or production.
 *
 * `protectedHosts` and `assertNotDeployedDatabase` read `secrets/*.vars` RELATIVE to the process
 * working directory, so these tests chdir into a temporary directory and write fixture var files
 * there. That also means they never read the real `secrets/` files, so the suite does not depend on
 * a developer having them and cannot leak a real hostname into output.
 */

const STAGING_HOST = "ep-fixture-staging.eu-west-2.aws.neon.tech";
const PRODUCTION_HOST = "ep-fixture-production.eu-west-2.aws.neon.tech";

let workDir: string;
let originalCwd: string;

function writeVarFiles(options: { staging?: string; production?: string }) {
  mkdirSync(join(workDir, "secrets"), { recursive: true });
  if (options.staging !== undefined) {
    writeFileSync(join(workDir, "secrets", "staging.vars"), options.staging, "utf8");
  }
  if (options.production !== undefined) {
    writeFileSync(join(workDir, "secrets", "production.vars"), options.production, "utf8");
  }
}

beforeEach(() => {
  originalCwd = process.cwd();
  workDir = mkdtempSync(join(tmpdir(), "protected-hosts-"));
  process.chdir(workDir);
});

afterEach(() => {
  process.chdir(originalCwd);
  rmSync(workDir, { recursive: true, force: true });
});

describe("normalizeHost", () => {
  it("treats a Neon pooled host and its direct host as the same database", () => {
    // Without this, naming the pooled form in DIRECT_URL would slip past a guard that recorded the
    // direct form — the whole control, bypassed by a URL spelling.
    expect(normalizeHost(`postgres://u:p@ep-x-pooler.eu-west-2.aws.neon.tech/neondb`)).toBe(
      normalizeHost(`postgres://u:p@ep-x.eu-west-2.aws.neon.tech/neondb`),
    );
  });

  it("lower-cases the host and ignores port, path and query", () => {
    expect(normalizeHost("postgres://u:p@EP-X.AWS.NEON.TECH:5432/db?sslmode=require")).toBe(
      "ep-x.aws.neon.tech",
    );
  });

  it("returns null when there is no host at all", () => {
    expect(normalizeHost("not-a-url")).toBeNull();
  });
});

describe("protectedHosts", () => {
  it("parses both the plain and the spaced-equals forms (#505)", () => {
    // #505 found two reference-database keys written with spaces around `=`. A line this fails to
    // parse is a protected host it fails to protect, and that failure is silent.
    writeVarFiles({
      staging: `DIRECT_URL=postgres://u:p@${STAGING_HOST}/neondb\n`,
      production: `DATABASE_URL = "postgres://u:p@${PRODUCTION_HOST}/neondb"\n`,
    });
    const { hosts, readFiles } = protectedHosts();
    expect(hosts.has(STAGING_HOST)).toBe(true);
    expect(hosts.has(PRODUCTION_HOST)).toBe(true);
    expect(readFiles).toHaveLength(2);
  });

  it("records which files were readable, so a gap is visible rather than assumed safe", () => {
    writeVarFiles({ staging: `DIRECT_URL=postgres://u:p@${STAGING_HOST}/neondb\n` });
    const { hosts, readFiles } = protectedHosts();
    expect(readFiles).toEqual(["secrets/staging.vars"]);
    expect(hosts.has(STAGING_HOST)).toBe(true);
  });

  it("reads nothing when neither file exists", () => {
    const { hosts, readFiles } = protectedHosts();
    expect(readFiles).toEqual([]);
    expect(hosts.size).toBe(0);
  });
});

describe("assertNotDeployedDatabase", () => {
  it("throws on an empty connection string", () => {
    writeVarFiles({ staging: `DIRECT_URL=postgres://u:p@${STAGING_HOST}/neondb\n` });
    expect(() => assertNotDeployedDatabase(undefined)).toThrow(/empty/i);
    expect(() => assertNotDeployedDatabase("")).toThrow(/empty/i);
  });

  it("throws when neither var file can be read, rather than assuming dev", () => {
    // The refusal that matters most: absence of evidence is not evidence of safety.
    expect(() => assertNotDeployedDatabase("postgres://u:p@ep-dev.aws.neon.tech/neondb")).toThrow(
      /none of .* could be read/i,
    );
  });

  it("throws when the host is staging, and when it is production", () => {
    writeVarFiles({
      staging: `DIRECT_URL=postgres://u:p@${STAGING_HOST}/neondb\n`,
      production: `DIRECT_URL=postgres://u:p@${PRODUCTION_HOST}/neondb\n`,
    });
    expect(() => assertNotDeployedDatabase(`postgres://u:p@${STAGING_HOST}/neondb`)).toThrow(
      /REFUSING TO RUN/,
    );
    expect(() => assertNotDeployedDatabase(`postgres://u:p@${PRODUCTION_HOST}/neondb`)).toThrow(
      /REFUSING TO RUN/,
    );
  });

  it("throws when a POOLED url names a host recorded in its direct form", () => {
    writeVarFiles({
      staging: `DIRECT_URL=postgres://u:p@ep-fixture.eu-west-2.aws.neon.tech/neondb\n`,
      production: "DIRECT_URL=postgres://u:p@ep-other.eu-west-2.aws.neon.tech/neondb\n",
    });
    expect(() =>
      assertNotDeployedDatabase("postgres://u:p@ep-fixture-pooler.eu-west-2.aws.neon.tech/neondb"),
    ).toThrow(/REFUSING TO RUN/);
  });

  it("returns the resolved host and files checked for a dev database", () => {
    writeVarFiles({
      staging: `DIRECT_URL=postgres://u:p@${STAGING_HOST}/neondb\n`,
      production: `DIRECT_URL=postgres://u:p@${PRODUCTION_HOST}/neondb\n`,
    });
    const result = assertNotDeployedDatabase(
      "postgres://u:p@ep-dev.eu-west-2.aws.neon.tech/neondb",
    );
    expect(result.host).toBe("ep-dev.eu-west-2.aws.neon.tech");
    expect(result.readFiles).toHaveLength(2);
  });
});

/**
 * #1825 — after the MerQify move the two files above named the OLD databases, while live staging,
 * production and the AFC cell sat in files no guard read. These pin the live files and the AFC keys.
 */
function writeVar(file: string, contents: string) {
  mkdirSync(join(workDir, "secrets"), { recursive: true });
  writeFileSync(join(workDir, file), contents, "utf8");
}

const LIVE = [
  { file: "secrets/merqify-staging.vars", key: "DIRECT_URL", host: "ep-live-mq-staging" },
  { file: "secrets/merqify-production.vars", key: "DATABASE_URL", host: "ep-live-mq-production" },
  { file: "secrets/afc-staging.vars", key: "AFC_DIRECT_URL", host: "ep-live-afc-staging" },
  { file: "secrets/afc-production.vars", key: "AFC_DATABASE_URL", host: "ep-live-afc-production" },
];

describe("the live databases (#1825)", () => {
  it("protects exactly the four live env files and the two old ones", () => {
    expect([...PROTECTED_VAR_FILES].sort()).toEqual(
      [
        "secrets/merqify-staging.vars",
        "secrets/merqify-production.vars",
        "secrets/afc-staging.vars",
        "secrets/afc-production.vars",
        "secrets/staging.vars",
        "secrets/production.vars",
      ].sort(),
    );
  });

  for (const { file, key, host } of LIVE) {
    it(`refuses ${file}'s host under ${key}, in direct and pooled form`, () => {
      writeVar(file, `${key}="postgres://u:p@${host}.c-2.eu-west-2.aws.neon.tech/neondb"\n`);
      expect(() =>
        assertNotDeployedDatabase(`postgres://u:p@${host}.c-2.eu-west-2.aws.neon.tech/neondb`),
      ).toThrow(/REFUSING TO RUN/);
      expect(() =>
        assertNotDeployedDatabase(
          `postgres://u:p@${host}-pooler.c-2.eu-west-2.aws.neon.tech/neondb`,
        ),
      ).toThrow(/REFUSING TO RUN/);
    });
  }

  it("still allows a dev host when only some of the files exist", () => {
    writeVar(LIVE[3].file, `AFC_DIRECT_URL=postgres://u:p@${LIVE[3].host}.aws.neon.tech/neondb\n`);
    const result = assertNotDeployedDatabase("postgres://u:p@ep-dev.aws.neon.tech/neondb");
    expect(result.readFiles).toEqual(["secrets/afc-production.vars"]);
  });
});

describe("protectedTargets (#1825)", () => {
  it("returns one entry per protected key found, across every protected file", () => {
    for (const { file, key, host } of LIVE) {
      writeVar(file, `${key}=postgres://u:p@${host}.aws.neon.tech/neondb\nOTHER=x\n`);
    }
    const targets = protectedTargets();
    expect(targets).toHaveLength(4);
    expect(targets.map((t) => t.label).sort()).toEqual(
      LIVE.map(({ file, key }) => `${file} ${key}`).sort(),
    );
  });

  it("throws when no protected file can be read, instead of allowing every target", () => {
    expect(() => protectedTargets()).toThrow(/none of .* could be read/i);
  });
});

describe("checkDestructiveTarget callers (#1825)", () => {
  function tsFiles(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return entry.name === "node_modules" ? [] : tsFiles(path);
      return entry.name.endsWith(".ts") ? [path] : [];
    });
  }

  it("take their forbidden list from protectedTargets and name no secrets file themselves", () => {
    const callers = ["scripts", "specs"]
      .flatMap((dir) => tsFiles(join(REPO_ROOT, dir)))
      .filter((path) => readFileSync(path, "utf8").includes("checkDestructiveTarget("));
    expect(callers.length).toBeGreaterThan(0);
    const offenders = callers.filter((path) => {
      const source = readFileSync(path, "utf8");
      return /secrets\/[\w-]+\.vars/.test(source) || !source.includes("protectedTargets()");
    });
    expect(offenders.map((path) => relative(REPO_ROOT, path))).toEqual([]);
  });
});
