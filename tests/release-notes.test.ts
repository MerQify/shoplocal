import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  checkReleaseFile,
  collectRelease,
  dependencyChanges,
  gitIn,
  isReleaseFileCommit,
  listRangeCommits,
  parseCommitMessage,
  releaseFrontMatter,
  renderIssueBody,
  renderReleaseNotes,
  repoUrlFromRemote,
  requirementLines,
  resolveProductionCommit,
  riskyPaths,
  type Git,
} from "@/scripts/release-notes-lib";

/**
 * #1806 — `npm run release:notes`. Everything runs against a throwaway git repository built
 * here, so the range, slice lookup and --check rules are proven without the real history or the
 * network (health reads are plain data passed to resolveProductionCommit).
 */

const TEMPLATE = readFileSync(
  join(__dirname, "..", "specs", "templates", "release-notes.md"),
  "utf8",
);

const VALIDATION = `# Widget (validation)

| Req | Testing area | How to verify |
|-----|--------------|---------------|
| R1  | Unit | \`tests/widget.test.ts\` covers it. |

## Staging checks

### SC-1: The widget shows on the home page

- **Covers:** #10
- **Prerequisites:** the demo customer account (password from the owner).
- **Automated tests:** \`tests/widget.test.ts\`

1. Open the home page.
   *Expected:* the widget is visible.
`;

let dir: string;
let git: Git;
const sha: Record<string, string> = {};

function write(path: string, text: string) {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
}

function commit(message: string): string {
  git(["add", "-A"]);
  git(["commit", "-q", "-m", message]);
  return git(["rev-parse", "HEAD"]);
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "release-notes-"));
  git = gitIn(dir);
  git(["init", "-q", "-b", "staging"]);
  git(["config", "user.name", "Fixture"]);
  git(["config", "user.email", "fixture@example.com"]);
  git(["config", "commit.gpgsign", "false"]);

  write("package.json", JSON.stringify({ dependencies: { a: "1.0.0" } }, null, 2));
  write("CHANGELOG.md", "# Changelog\n");
  write("wrangler.toml", "name = 'x'\n");
  sha.prod = commit("Initial");

  write(
    "specs/2026-12-10-widget/requirements.md",
    "# Widget\n\nTracking issue #10.\n\nR1. The widget shows.\n",
  );
  write("specs/2026-12-10-widget/validation.md", VALIDATION);
  write(
    "specs/2026-12-10-widget/build-notes.md",
    "## Known-shaky areas\n\n- The widget flickers.\n",
  );
  write("lib/widget.ts", "export const widget = 1;\n");
  write("tests/widget.test.ts", "// test\n");
  write("prisma/migrations/20261210_widget/migration.sql", "-- CreateTable\n");
  write("package.json", JSON.stringify({ dependencies: { a: "1.1.0", b: "2.0.0" } }, null, 2));
  write("CHANGELOG.md", "# Changelog\n\n- Widget added (#10).\n");
  sha.widget = commit("Add the widget (#11)");

  write("specs/roadmap.md", "| 2026-12-10 | widget |\n");
  sha.docs = commit("docs: roadmap row (#12)");

  write(".github/workflows/deploy.yml", "on: push\n");
  write("lib/config.ts", "export {};\n");
  write("workers/jobs/wrangler.toml", "name = 'jobs'\n");
  sha.infra = commit("Tidy the deploy workflow (#14)\n\nCloses #13");
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function complete(text: string, from: string, to: string, extra = ""): string {
  return `---
id: release-fixture
from: "${from}"
to: "${to}"
promotion: 20
release-issue: 21
---

# Release

Commits: ${sha.widget.slice(0, 8)}, ${sha.docs.slice(0, 8)}, ${sha.infra.slice(0, 8)}.
Tests: \`tests/widget.test.ts\`.
${extra}${text}`;
}

describe("parseCommitMessage", () => {
  it("takes the trailing (#N) as the PR and other numbers as issues", () => {
    expect(parseCommitMessage("Tell them to wait (#1808) (#1809)", "")).toEqual({
      pr: 1809,
      issues: [1808],
    });
  });

  it("adds closing keywords from the body", () => {
    expect(parseCommitMessage("Tidy (#14)", "Closes #13\nfixes #9")).toEqual({
      pr: 14,
      issues: [9, 13],
    });
  });

  it("reads a promotion merge's PR", () => {
    expect(parseCommitMessage("Merge pull request #1810 from MerQify/staging", "")).toEqual({
      pr: 1810,
      issues: [],
    });
  });
});

describe("listRangeCommits", () => {
  it("lists every first-parent commit in the range, oldest first, with PR and issues", () => {
    const commits = listRangeCommits(git, sha.prod, sha.infra);
    expect(commits.map((c) => c.sha)).toEqual([sha.widget, sha.docs, sha.infra]);
    expect(commits.map((c) => c.pr)).toEqual([11, 12, 14]);
    expect(commits[2].issues).toEqual([13]);
  });

  it("expands a promotion merge on main into the commits it brought in", () => {
    git(["checkout", "-q", "-b", "main", sha.prod]);
    git(["merge", "-q", "--no-ff", "-m", "Merge pull request #20 from fixture/staging", sha.infra]);
    const merge = git(["rev-parse", "HEAD"]);
    git(["checkout", "-q", "staging"]);

    const commits = listRangeCommits(git, sha.prod, merge);
    expect(commits.map((c) => c.sha)).toEqual([sha.widget, sha.docs, sha.infra]);
    expect(commits.every((c) => c.promotedBy?.sha === merge && c.promotedBy.pr === 20)).toBe(true);
  });
});

describe("renderReleaseNotes", () => {
  let text: string;
  beforeAll(() => {
    const data = collectRelease(git, {
      from: sha.prod,
      to: sha.infra,
      date: "2026-12-10",
      repoUrl: null,
    });
    text = renderReleaseNotes(TEMPLATE, data);
  });

  it("fills the front-matter range and leaves promotion and release-issue empty", () => {
    const fm = releaseFrontMatter(text);
    expect(fm.from).toBe(sha.prod.slice(0, 8));
    expect(fm.to).toBe(sha.infra.slice(0, 8));
    expect(fm.promotion).toBeNull();
    expect(fm.releaseIssue).toBeNull();
  });

  it("lists every commit with its PR and issues", () => {
    expect(text).toContain(`| #10 | #11 / \`${sha.widget.slice(0, 8)}\` | Add the widget (#11) |`);
    expect(text).toContain(`#14 / \`${sha.infra.slice(0, 8)}\``);
    expect(text).toContain(
      `| none | #12 / \`${sha.docs.slice(0, 8)}\` | docs: roadmap row (#12) | Documentation. |`,
    );
  });

  it("copies the slice's requirements, staging checks and test links", () => {
    expect(text).toContain("- R1. The widget shows.");
    expect(text).toContain("### RC-1: The widget shows on the home page");
    expect(text).toContain("*Expected:* the widget is visible.");
    expect(text).toContain("| RC-1 | #10 | The widget shows on the home page |");
    expect(text).toContain("| #10 | R1 | `tests/widget.test.ts` |");
    expect(text).toContain("- [ ] RC-1 The widget shows on the home page");
    expect(text).toContain("- The widget flickers.");
  });

  it("copies the CHANGELOG lines added in the range", () => {
    expect(text).toContain("- Widget added (#10).");
  });

  it("flags every risky path in the impact and deployment sections", () => {
    const impact = text.slice(text.indexOf("## 9."), text.indexOf("## 10."));
    const deployment = text.slice(text.indexOf("## 10."), text.indexOf("## 11."));
    for (const path of [
      "prisma/migrations/20261210_widget/migration.sql",
      ".github/workflows/deploy.yml",
      "lib/config.ts",
      "workers/jobs/wrangler.toml",
    ]) {
      expect(impact).toContain(path);
      expect(deployment).toContain(path);
    }
    expect(impact).toContain("a (dependencies): 1.0.0 → 1.1.0");
    expect(impact).toContain("b (dependencies): none → 2.0.0");
    expect(text).toContain("Includes a database migration");
  });

  it("marks what it cannot judge TODO(release), and only outside the template comment", () => {
    expect(text).toContain("TODO(release): why");
    expect(text).toMatch(/Rollback \(owner\):\*\* TODO\(release\)/);
    expect(text).not.toContain("<!--");
    expect(text).not.toMatch(/\{\{\w+\}\}/);
  });

  it("is refused by --check until finished", () => {
    const problems = checkReleaseFile(git, text);
    expect(problems.some((p) => p.includes("TODO(release) marker"))).toBe(true);
    expect(problems).toContain("front-matter `release-issue` is empty");
  });

  it("produces a release-issue body with one box per check, post-release checks, evidence and approval", () => {
    const body = renderIssueBody(text, "releases/2026-12-10-abc.md", null);
    expect(body).toContain("- [ ] RC-1 The widget shows on the home page");
    expect(body).toContain(
      "- [ ] `/api/health` on all three production sites reports the promotion's merge commit.",
    );
    expect(body).toContain("| Check | Result | Tester | Date | Evidence |");
    expect(body).toContain("pastes this issue's link in the approval comment");
  });
});

describe("checkReleaseFile", () => {
  it("passes a complete file", () => {
    expect(checkReleaseFile(git, complete("", sha.prod, sha.infra))).toEqual([]);
  });

  it("fails on a test path that does not exist at `to`", () => {
    const problems = checkReleaseFile(
      git,
      complete("See `tests/missing.test.ts`.\n", sha.prod, sha.infra),
    );
    expect(problems).toEqual([expect.stringContaining("tests/missing.test.ts")]);
  });

  it("fails on an omitted commit", () => {
    const text = complete("", sha.prod, sha.infra).replace(sha.docs.slice(0, 8), "");
    expect(checkReleaseFile(git, text)).toEqual([
      expect.stringContaining(`omits commit ${sha.docs.slice(0, 8)}`),
    ]);
  });

  it("fails on an empty release-issue", () => {
    const text = complete("", sha.prod, sha.infra).replace(
      "release-issue: 21",
      'release-issue: ""',
    );
    expect(checkReleaseFile(git, text)).toEqual(["front-matter `release-issue` is empty"]);
  });

  it("refuses a secret key followed by a value", () => {
    const problems = checkReleaseFile(
      git,
      complete("DATABASE_URL=postgres://u:p@host/db\n", sha.prod, sha.infra),
    );
    expect(problems).toEqual([expect.stringContaining("DATABASE_URL")]);
  });

  it("accepts a secret key named without a value", () => {
    const text = complete(
      "The password is `DEMO_ACCOUNT_PASSWORD` in `secrets/merqify-staging.vars`.\n",
      sha.prod,
      sha.infra,
    );
    expect(checkReleaseFile(git, text)).toEqual([]);
  });

  it("does not require the commit that adds the release file itself", () => {
    write("releases/2026-12-10-fixture.md", "notes\n");
    write("CHANGELOG.md", "# Changelog\n\n- Widget added (#10).\n- Release notes.\n");
    const releaseCommit = commit("docs: release notes (#15)");
    expect(isReleaseFileCommit({ files: ["releases/a.md", "CHANGELOG.md"] })).toBe(true);
    expect(isReleaseFileCommit({ files: ["releases/a.md", "lib/x.ts"] })).toBe(false);
    expect(checkReleaseFile(git, complete("", sha.prod, releaseCommit))).toEqual([]);
  });

  it("exempts the release commit that also re-indexes the KMS-generated files (#1816)", () => {
    // `kms:check-generated` makes the commit adding a front-mattered release file update both
    // generated artefacts, so the exemption must accept them (f76eb47c's exact file list).
    const files = [
      "ARTIFACT_INDEX.md",
      "CHANGELOG.md",
      "app/(admin)/staff/runbook/docs.ts",
      "releases/2026-12-09-93f8950.md",
    ];
    expect(isReleaseFileCommit({ files })).toBe(true);
    expect(isReleaseFileCommit({ files: ["ARTIFACT_INDEX.md", "CHANGELOG.md"] })).toBe(false);
    expect(isReleaseFileCommit({ files: [...files, "app/(admin)/staff/runbook/page.tsx"] })).toBe(
      false,
    );

    write("releases/2026-12-11-fixture.md", "notes\n");
    write("ARTIFACT_INDEX.md", "# index\n");
    write("app/(admin)/staff/runbook/docs.ts", "export const DOC_ARTICLES = [];\n");
    const indexedCommit = commit("docs: release notes and index (#16)");
    expect(checkReleaseFile(git, complete("", sha.prod, indexedCommit))).toEqual([]);
  });

  it("uses --from/--to overrides in place of the front-matter range", () => {
    const text = complete("", "0000000", "0000000");
    expect(checkReleaseFile(git, text, { from: sha.prod, to: sha.infra })).toEqual([]);
    expect(checkReleaseFile(git, text)).toEqual([
      expect.stringContaining("cannot resolve the range"),
    ]);
  });
});

describe("resolveProductionCommit", () => {
  it("returns the commit every host agrees on", () => {
    expect(
      resolveProductionCommit([
        { host: "a", commit: "0038093" },
        { host: "b", commit: "0038093e" },
      ]),
    ).toEqual({ ok: true, commit: "0038093" });
  });

  it("stops with both values printed when hosts disagree", () => {
    const r = resolveProductionCommit([
      { host: "aheed.merqify.com", commit: "0038093" },
      { host: "www.aheedfoodcentre.co.uk", commit: "25eeb83" },
    ]);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).toContain("aheed.merqify.com: 0038093");
      expect(r.message).toContain("www.aheedfoodcentre.co.uk: 25eeb83");
    }
  });

  it("stops when a host cannot be read", () => {
    const r = resolveProductionCommit([
      { host: "a", commit: "0038093" },
      { host: "b", commit: null },
    ]);
    expect(r.ok).toBe(false);
  });
});

describe("helpers", () => {
  it("flags only the risky paths", () => {
    expect(
      riskyPaths(["lib/auth.ts", "wrangler.toml", "lib/config/index.ts", "docs/x.md"]).map(
        (r) => r.path,
      ),
    ).toEqual(["lib/config/index.ts", "wrangler.toml"]);
  });

  it("reports dependency changes and ignores script changes", () => {
    const a = JSON.stringify({ scripts: { x: "1" }, devDependencies: { v: "1" } });
    const b = JSON.stringify({ scripts: { x: "2" }, devDependencies: { v: "1" } });
    expect(dependencyChanges(a, b)).toEqual([]);
  });

  it("reads requirements in each written form", () => {
    expect(requirementLines("R1. One.\nmore\nR2. Two.")).toEqual(["R1. One.", "R2. Two."]);
    expect(requirementLines("- **R1:** One.\n- **R2:** Two.")).toEqual([
      "**R1:** One.",
      "**R2:** Two.",
    ]);
    expect(requirementLines("# T\n\n- Do one thing.\n  - detail\n- Do another.")).toEqual([
      "Do one thing.",
      "Do another.",
    ]);
  });

  it("derives the repository URL from https and ssh remotes", () => {
    expect(repoUrlFromRemote("https://github.com/MerQify/shoplocal.git")).toBe(
      "https://github.com/MerQify/shoplocal",
    );
    expect(repoUrlFromRemote("git@github.com:MerQify/shoplocal.git")).toBe(
      "https://github.com/MerQify/shoplocal",
    );
    expect(repoUrlFromRemote(null)).toBeNull();
  });
});

describe("the pilot release file", () => {
  it("carries front-matter naming its promotion and release issue", () => {
    const text = readFileSync(join(__dirname, "..", "releases", "2026-12-07-0038093.md"), "utf8");
    expect(releaseFrontMatter(text)).toEqual({
      from: "25eeb83",
      to: "0038093",
      promotion: 1810,
      releaseIssue: 1807,
    });
  });
});
