import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkReferenceWriteUrl } from "../scripts/lib/reference-target";

const root = join(__dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

describe("checkReferenceWriteUrl (#1123 R1)", () => {
  it("refuses an absent or blank URL", () => {
    expect(checkReferenceWriteUrl(undefined)).toMatchObject({ ok: false, reason: expect.stringMatching(/not set/) }); // prettier-ignore
    expect(checkReferenceWriteUrl("   ")).toMatchObject({ ok: false, reason: expect.stringMatching(/not set/) }); // prettier-ignore
  });

  it("refuses an unparseable URL", () => {
    expect(checkReferenceWriteUrl("not a url")).toMatchObject({ ok: false, reason: expect.stringMatching(/valid URL/) }); // prettier-ignore
  });

  it("refuses a pooled host, naming -pooler", () => {
    const verdict = checkReferenceWriteUrl(
      "postgresql://u:p@ep-example-abc123-pooler.c-2.eu-west-2.aws.neon.tech/db?sslmode=require",
    );
    expect(verdict.ok).toBe(false);
    if (!verdict.ok) {
      expect(verdict.reason).toContain("-pooler");
      expect(verdict.reason).not.toContain("u:p@");
    }
  });

  it("accepts a direct host and returns the host only", () => {
    expect(
      checkReferenceWriteUrl(
        "postgresql://u:p@ep-example-abc123.c-2.eu-west-2.aws.neon.tech/db?sslmode=require",
      ),
    ).toEqual({ ok: true, host: "ep-example-abc123.c-2.eu-west-2.aws.neon.tech" });
  });

  it("does not mistake a name merely containing 'pooler' for a pooled host", () => {
    expect(checkReferenceWriteUrl("postgresql://u:p@ep-poolers-db.example.tech/db").ok).toBe(true);
  });
});

describe("workflows (#1123 R4, R6)", () => {
  it("checks the write target after materialising the file and before migrating", () => {
    const sync = read(".github/workflows/sync-reference-data.yml");
    const materialise = sync.indexOf("name: Materialise the environment file");
    const check = sync.indexOf(
      'npx tsx scripts/check-reference-write-target.ts --env-file "$RUNNER_TEMP/target.vars"',
    );
    const migrate = sync.indexOf("name: Apply reference-database migrations");
    expect(materialise).toBeGreaterThan(-1);
    expect(check).toBeGreaterThan(materialise);
    expect(migrate).toBeGreaterThan(check);
  });

  it.each([".github/workflows/deploy-staging.yml", ".github/workflows/deploy-production.yml"])(
    "%s reads no UK_LOCATION_REF_DATABASE_URL secret (it exists in no GitHub environment)",
    (path) => {
      const source = read(path);
      expect(source).not.toContain("secrets.UK_LOCATION_REF_DATABASE_URL");
      expect(source).toContain(
        "UK_LOCATION_REF_DATABASE_URL: ${{ secrets.UK_LOCATION_REF_DIRECT_URL }}",
      );
    },
  );
});
