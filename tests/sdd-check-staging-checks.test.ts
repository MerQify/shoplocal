import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  GATE5_FROM,
  parseStagingChecks,
  sliceNeedsStagingChecks,
  stagingChecksProblems,
} from "@/scripts/sdd-staging-checks";

/**
 * #1806 R4 — `sdd:preclear` refuses a new slice whose validation.md has no Staging checks, or a
 * step without an *Expected:* result. Proven against fixture text, never the real slices.
 */

const COMPLETE = `# X (validation)

## Validation steps

| Req | Testing area | How to verify |
|-----|--------------|---------------|
| R1  | Unit | \`tests/x.test.ts\` |

## Staging checks

### SC-1: The basket keeps its items

- **Covers:** #42, #43
- **Prerequisites:** the demo customer account (password from the owner).
- **Automated tests:** \`tests/basket.test.ts\`, \`lib/basket/merge.test.ts\`

1. Add two items to the basket.
   *Expected:* the basket badge shows 2.
2. Reload the page. *Expected:* the badge still shows 2.

### SC-2: Nothing visible changes

1. Open \`/api/health\` on aheed-staging.
   *Expected:* it reports the release commit.

## Something after
`;

describe("stagingChecksProblems", () => {
  it("passes a complete section", () => {
    expect(stagingChecksProblems(COMPLETE)).toEqual([]);
  });

  it("fails a validation.md with no Staging checks section", () => {
    expect(stagingChecksProblems("# X\n\n## Validation steps\n")).toEqual([
      "validation.md has no `## Staging checks` section",
    ]);
  });

  it("fails a section with no check heading", () => {
    expect(stagingChecksProblems("## Staging checks\n\nTBD\n")).toEqual([
      "`## Staging checks` has no `### SC-n: title` check",
    ]);
  });

  it("fails a step without an *Expected:* result", () => {
    const text = COMPLETE.replace(
      "2. Reload the page. *Expected:* the badge still shows 2.",
      "2. Reload the page.",
    );
    expect(stagingChecksProblems(text)).toEqual(["SC-1 step 2 has no *Expected:* result"]);
  });

  it("fails a check with no numbered steps", () => {
    const text = "## Staging checks\n\n### SC-1: Looks fine\n\n*Expected:* nothing to do.\n";
    expect(stagingChecksProblems(text)).toEqual(["SC-1 has no numbered steps"]);
  });

  it("passes the template's own example", () => {
    const template = readFileSync(
      join(__dirname, "..", "specs", "templates", "feature-spec", "validation.md"),
      "utf8",
    );
    expect(stagingChecksProblems(template)).toEqual([]);
  });
});

describe("parseStagingChecks", () => {
  it("reads each check's ID, title, issues, prerequisites and tests", () => {
    const [first, second] = parseStagingChecks(COMPLETE);
    expect(first).toMatchObject({
      id: "SC-1",
      title: "The basket keeps its items",
      covers: [42, 43],
      prerequisites: "the demo customer account (password from the owner).",
      tests: ["tests/basket.test.ts", "lib/basket/merge.test.ts"],
    });
    expect(second.id).toBe("SC-2");
    expect(second.body).not.toContain("Something after");
  });
});

describe("sliceNeedsStagingChecks", () => {
  it("applies to slices dated on or after the cut-over, not before", () => {
    expect(sliceNeedsStagingChecks(`${GATE5_FROM}-new-thing`)).toBe(true);
    expect(sliceNeedsStagingChecks("2099-01-01-later")).toBe(true);
    expect(sliceNeedsStagingChecks("2026-11-27-storefront-security")).toBe(false);
  });
});
