/**
 * #1932: the add-only migration rules. Each rule is tested firing and, beside it, its nearest
 * harmless form not firing — the false positive is what would make the approval header routine.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  findDestructiveStatements,
  hashMigration,
  maskSql,
  parseApproval,
  trigramIndexNames,
  type MigrationRule,
} from "../scripts/migration-safety";

const rules = (sql: string, trigramIndexes?: ReadonlySet<string>): MigrationRule[] =>
  findDestructiveStatements(sql, { trigramIndexes }).map((finding) => finding.rule);

const migration = (name: string) => readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8");

describe("drop-object (R5)", () => {
  it("fires on DROP TABLE, DROP TYPE and DROP EXTENSION", () => {
    expect(rules('DROP TABLE "X";')).toEqual(["drop-object"]);
    expect(rules('DROP TYPE "E";')).toEqual(["drop-object"]);
    expect(rules("DROP EXTENSION pg_trgm;")).toEqual(["drop-object"]);
  });

  it("does not fire on CREATE TABLE", () => {
    expect(rules('CREATE TABLE "X" ("id" TEXT);')).toEqual([]);
  });
});

describe("drop-column (R6)", () => {
  it("fires on DROP COLUMN and on the bare DROP form", () => {
    expect(rules('ALTER TABLE "T" DROP COLUMN "c";')).toEqual(["drop-column"]);
    expect(rules('ALTER TABLE "T" DROP "c";')).toEqual(["drop-column"]);
  });

  it("does not fire on DROP CONSTRAINT, DROP DEFAULT or DROP NOT NULL", () => {
    expect(rules('ALTER TABLE "T" DROP CONSTRAINT "T_x_fkey";')).toEqual([]);
    expect(rules('ALTER TABLE "T" ALTER COLUMN "c" DROP DEFAULT;')).toEqual([]);
    expect(rules('ALTER TABLE "T" ALTER COLUMN "c" DROP NOT NULL;')).toEqual([]);
  });
});

describe("alter-column-type (R7)", () => {
  it("fires on TYPE and SET DATA TYPE", () => {
    expect(rules('ALTER TABLE "T" ALTER COLUMN "c" TYPE INTEGER;')).toEqual(["alter-column-type"]);
    expect(rules('ALTER TABLE "T" ALTER COLUMN "c" SET DATA TYPE TEXT;')).toEqual([
      "alter-column-type",
    ]);
  });

  it("does not fire on adding an enum value", () => {
    expect(rules(`ALTER TYPE "E" ADD VALUE 'X';`)).toEqual([]);
  });
});

describe("set-not-null (R8)", () => {
  it("fires on SET NOT NULL", () => {
    expect(rules('ALTER TABLE "T" ALTER COLUMN "c" SET NOT NULL;')).toEqual(["set-not-null"]);
  });

  it("does not fire on DROP NOT NULL", () => {
    expect(rules('ALTER TABLE "T" ALTER COLUMN "c" DROP NOT NULL;')).toEqual([]);
  });
});

describe("add-required-column (R9)", () => {
  it("fires on a NOT NULL column with no default", () => {
    expect(rules('ALTER TABLE "T" ADD COLUMN "c" TEXT NOT NULL;')).toEqual(["add-required-column"]);
  });

  it("does not fire with a default, when nullable, or when generated", () => {
    expect(rules(`ALTER TABLE "T" ADD COLUMN "c" TEXT NOT NULL DEFAULT 'x';`)).toEqual([]);
    expect(rules('ALTER TABLE "T" ADD COLUMN "c" TEXT;')).toEqual([]);
    expect(
      rules('ALTER TABLE "T" ADD COLUMN "c" INTEGER GENERATED ALWAYS AS (1) STORED NOT NULL;'),
    ).toEqual([]);
  });
});

describe("rename (R10)", () => {
  it("fires on every table and type rename form", () => {
    expect(rules('ALTER TABLE "T" RENAME COLUMN "a" TO "b";')).toEqual(["rename"]);
    expect(rules('ALTER TABLE "T" RENAME TO "U";')).toEqual(["rename"]);
    expect(rules('ALTER TABLE "T" RENAME CONSTRAINT "a" TO "b";')).toEqual(["rename"]);
    expect(rules('ALTER TYPE "E" RENAME TO "E_old";')).toEqual(["rename"]);
    expect(rules(`ALTER TYPE "E" RENAME VALUE 'A' TO 'B';`)).toEqual(["rename"]);
  });

  it("does not fire on an index rename or a column named for renaming", () => {
    expect(rules('ALTER INDEX "a" RENAME TO "b";')).toEqual([]);
    expect(
      rules('ALTER TABLE "T" ADD COLUMN "renameMatched" BOOLEAN NOT NULL DEFAULT true;'),
    ).toEqual([]);
  });
});

describe("drop-trigram-index (R11)", () => {
  const trigram = trigramIndexNames([migration("20260820143949_p7_5de_order_search_trigram")]);

  it("derives the protected names from the migration that creates them", () => {
    expect([...trigram].sort()).toEqual([
      "order_guestemail_trgm_idx",
      "order_ordernumber_trgm_idx",
      "user_email_trgm_idx",
    ]);
  });

  it("fires on dropping a trigram index, with or without IF EXISTS", () => {
    expect(rules('DROP INDEX "Order_orderNumber_trgm_idx";', trigram)).toEqual([
      "drop-trigram-index",
    ]);
    expect(rules('DROP INDEX IF EXISTS "User_email_trgm_idx";', trigram)).toEqual([
      "drop-trigram-index",
    ]);
  });

  it("does not fire on dropping any other index", () => {
    expect(rules('DROP INDEX "Product_slug_idx";', trigram)).toEqual([]);
  });
});

describe("delete-rows (R12)", () => {
  it("fires on DELETE FROM and TRUNCATE", () => {
    expect(rules('DELETE FROM "T";')).toEqual(["delete-rows"]);
    expect(rules('TRUNCATE "T";')).toEqual(["delete-rows"]);
  });

  it("does not fire on UPDATE", () => {
    expect(rules('UPDATE "T" SET "c" = 1;')).toEqual([]);
  });
});

describe("statement handling", () => {
  it("reports one finding for one destructive action beside a harmless one (R13)", () => {
    const findings = findDestructiveStatements(
      'ALTER TABLE "T" ADD COLUMN "a" TEXT, DROP COLUMN "b";',
    );
    expect(findings.map((finding) => finding.rule)).toEqual(["drop-column"]);
  });

  it("ignores comments and string literals but not dollar-quoted bodies (R14)", () => {
    expect(rules('-- DROP TABLE "X";')).toEqual([]);
    expect(rules('/* DROP TABLE "X"; */')).toEqual([]);
    expect(rules(`UPDATE "T" SET "note" = 'DROP TABLE x';`)).toEqual([]);
    expect(rules('DO $$ BEGIN DROP TABLE "X"; END $$;')).toEqual(["drop-object"]);
  });

  it("finds a destructive statement behind a PL/pgSQL condition", () => {
    const sql =
      'DO $$ BEGIN IF EXISTS (SELECT 1 FROM information_schema.columns) THEN ALTER TABLE "T" DROP COLUMN "c"; END IF; END $$;';
    expect(rules(sql)).toEqual(["drop-column"]);
  });

  it("reports the line where each statement starts (R15)", () => {
    const sql =
      '-- one\n-- two\nDROP TABLE "A";\nALTER TABLE "T"\n  DROP COLUMN "c",\n  ADD COLUMN "d" TEXT;\n';
    expect(findDestructiveStatements(sql).map((finding) => finding.line)).toEqual([3, 4]);
  });

  it("keeps every offset when masking", () => {
    const sql = "SELECT 'a;b' -- note\n/* x */ 1;";
    expect(maskSql(sql)).toHaveLength(sql.length);
    expect(maskSql(sql).split("\n")).toHaveLength(2);
  });
});

describe("approval header (R16)", () => {
  it("approves a header with an issue number and a reason of 10 or more characters", () => {
    expect(
      parseApproval(
        '-- approved-destructive: #1932 drop the unused column\nALTER TABLE "T" DROP COLUMN "c";',
      ),
    ).toEqual({ issue: 1932, reason: "drop the unused column" });
  });

  it("does not approve a header with no number or a short reason", () => {
    expect(parseApproval("-- approved-destructive: drop it now")).toBeNull();
    expect(parseApproval("-- approved-destructive: #1932 short")).toBeNull();
  });
});

describe("baseline hashes (R18)", () => {
  it("hashes a CRLF file the same as its LF form", () => {
    expect(hashMigration("A;\r\nB;\r\n")).toBe(hashMigration("A;\nB;\n"));
  });

  it("changes when the file is edited", () => {
    expect(hashMigration("A;\n")).not.toBe(hashMigration("A;\n-- edited\n"));
  });
});

describe("real migrations (R19)", () => {
  it("catches the column drops in a real past migration", () => {
    expect(rules(migration("20261110120000_vendor_enquiries_reshape"))).toContain("drop-column");
  });

  it("passes the additive themes migration", () => {
    expect(findDestructiveStatements(migration("20261225120000_multi_theme_storefronts"))).toEqual(
      [],
    );
  });
});
