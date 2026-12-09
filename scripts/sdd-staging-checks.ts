/**
 * Staging checks: the human half of gate 5, "Human validation before release" (#1806).
 *
 * Each slice's `validation.md` carries a `## Staging checks` section (template:
 * `specs/templates/feature-spec/validation.md`): one `### SC-n: title` block per check, with
 * Covers / Prerequisites / Automated tests lines and numbered steps, every step carrying an
 * `*Expected:*` result. `npm run sdd:preclear` refuses a new slice without them, and
 * `release:notes` copies them into the release notes.
 *
 * Pure and importable, for the same reason as `sdd-promotions.ts`: `sdd-check.ts` exits at
 * module scope, so its rules can only be proven against fixture text if they live here.
 */

/**
 * Slices dated on or after this day must carry staging checks; promotions merged on or after it
 * must have a release file (`sdd-promotions.ts`). Older slices are not back-filled (R4).
 * **Set to the day #1806 merges to `staging`** — a slice folder name is YYYY-MM-DD-prefixed, so
 * a string compare against it is chronological.
 */
export const GATE5_FROM = "2026-12-08";

export type StagingCheck = {
  /** `SC-1`, as written in the slice. */
  id: string;
  title: string;
  /** Issue numbers from the `**Covers:**` line. */
  covers: number[];
  prerequisites: string | null;
  /** Test paths from the `**Automated tests:**` line. */
  tests: string[];
  /** Everything under the heading, verbatim. */
  body: string;
};

const SECTION_HEADING = /^##\s+Staging checks\s*$/im;
const CHECK_HEADING = /^###\s+([A-Z]+-\d+)\s*[:—-]\s*(.+?)\s*$/;
const STEP = /^\s{0,3}\d+\.\s/;
const EXPECTED = /\*Expected:\*/;

/**
 * Test files this repo's suites name: `tests/x.test.ts`, `lib/a/b.test.ts`, `.tsx`. Anchored on a
 * top-level source directory, so a pinned link (`…/blob/d140561d/tests/x.test.ts`) yields the
 * repository path, not the URL.
 */
export const TEST_PATH =
  /(?<![\w.-])((?:tests|lib|app|components|features|scripts|kms|workers|prisma|hooks|docs)\/(?:[\w.()[\]-]+\/)*[\w.-]+\.test\.tsx?)/g;

export function testPathsIn(text: string): string[] {
  return [...new Set([...text.matchAll(TEST_PATH)].map((m) => m[1]))];
}

/** Text from a `## heading` to the next `## ` heading (exclusive), or null when absent. */
export function sectionBody(markdown: string, heading: RegExp): string | null {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((l) => heading.test(l));
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^##\s/.test(l));
  return (end === -1 ? rest : rest.slice(0, end)).join("\n").trim();
}

export function stagingChecksSection(validationMd: string): string | null {
  return sectionBody(validationMd, SECTION_HEADING);
}

/** Numbered steps, each with its continuation lines, so `*Expected:*` may sit on the next line. */
export function stepsIn(text: string): string[] {
  const steps: string[] = [];
  let current: string[] | null = null;
  for (const line of text.split(/\r?\n/)) {
    if (STEP.test(line)) {
      if (current) steps.push(current.join("\n"));
      current = [line];
    } else if (/^#{1,6}\s/.test(line)) {
      if (current) steps.push(current.join("\n"));
      current = null;
    } else if (current) {
      current.push(line);
    }
  }
  if (current) steps.push(current.join("\n"));
  return steps;
}

export function parseStagingChecks(validationMd: string): StagingCheck[] {
  const section = stagingChecksSection(validationMd);
  if (!section) return [];
  const checks: StagingCheck[] = [];
  let current: { id: string; title: string; lines: string[] } | null = null;
  const flush = () => {
    if (!current) return;
    const body = current.lines.join("\n").trim();
    const field = (name: string) =>
      new RegExp(`^\\s*-\\s*\\*\\*${name}:\\*\\*\\s*(.+)$`, "im").exec(body)?.[1].trim() ?? null;
    const covers = field("Covers");
    const tests = field("Automated tests");
    checks.push({
      id: current.id,
      title: current.title,
      covers: covers ? [...covers.matchAll(/#(\d+)/g)].map((m) => Number(m[1])) : [],
      prerequisites: field("Prerequisites"),
      tests: tests ? testPathsIn(tests) : [],
      body,
    });
  };
  for (const line of section.split(/\r?\n/)) {
    const heading = CHECK_HEADING.exec(line);
    if (heading) {
      flush();
      current = { id: heading[1], title: heading[2], lines: [] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  flush();
  return checks;
}

/**
 * Problems that fail a slice at `sdd:preclear` (R4): no section, no check, a check without a
 * step, or a step without an `*Expected:*` result. Empty means the section is complete.
 */
export function stagingChecksProblems(validationMd: string): string[] {
  const section = stagingChecksSection(validationMd);
  if (section === null) return ["validation.md has no `## Staging checks` section"];
  const checks = parseStagingChecks(validationMd);
  if (checks.length === 0) {
    return ["`## Staging checks` has no `### SC-n: title` check"];
  }
  const problems: string[] = [];
  for (const check of checks) {
    const steps = stepsIn(check.body);
    if (steps.length === 0) problems.push(`${check.id} has no numbered steps`);
    steps.forEach((step, i) => {
      if (!EXPECTED.test(step)) {
        problems.push(`${check.id} step ${i + 1} has no *Expected:* result`);
      }
    });
  }
  return problems;
}

/** Does this slice folder fall under the staging-checks rule? */
export function sliceNeedsStagingChecks(slice: string, from: string = GATE5_FROM): boolean {
  return slice.slice(0, 10) >= from;
}
