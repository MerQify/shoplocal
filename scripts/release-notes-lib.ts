/**
 * Release notes for a `staging` → `main` promotion (gate 5, #1806).
 *
 * `npm run release:notes` assembles the mechanical parts of a release's notes from git: the range
 * (production's commit to `origin/staging`), every change commit with its PR and issues, the
 * slices they touched, those slices' requirements, staging checks and tests, the CHANGELOG lines
 * added, and every risky path. What needs judgement (why, regression risk, impact, rollback) it
 * marks `TODO(release)`, and `--check` refuses the file until a person has filled it.
 *
 * Git is the only input apart from the health reads, which the CLI (`release-notes.ts`) injects,
 * so everything here runs against fixture repositories. Shape copied from `sdd-promotions.ts`:
 * logic here, process exit and network in the CLI.
 */
import { execFileSync } from "node:child_process";
import matter from "gray-matter";
import { GENERATED_ARTIFACTS } from "../kms/scripts/build-index";
import {
  parseStagingChecks,
  sectionBody,
  testPathsIn,
  type StagingCheck,
} from "./sdd-staging-checks";

export const TODO = "TODO(release)";

/** Runs git with these arguments and returns trimmed stdout; throws when git fails. */
export type Git = (args: string[]) => string;

export function gitIn(cwd: string): Git {
  return (args) =>
    execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 64 * 1024 * 1024,
    }).trim();
}

function tryGit(git: Git, args: string[]): string | null {
  try {
    return git(args);
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ range

export type ReleaseCommit = {
  sha: string;
  /** 8 characters, as the pilot cites them; 7 is the matching prefix. */
  short: string;
  subject: string;
  pr: number | null;
  issues: number[];
  files: string[];
  /** The promotion merge that brought this commit to `to`, when the range spans `main`. */
  promotedBy: { sha: string; pr: number | null } | null;
};

const SHORT = 8;
/** Matching prefix: health reports 7 characters, and roadmap rows use 7-8. */
export const SHA_PREFIX = 7;

/**
 * PR and issues from a squash commit. The PR is the trailing `(#N)` GitHub appends; any other
 * `#N` in the subject is an issue (`Fix x (#1808) (#1809)` = issue 1808, PR 1809), and so is
 * every `Closes/Fixes/Resolves #N` in the body.
 */
export function parseCommitMessage(
  subject: string,
  body: string,
): { pr: number | null; issues: number[] } {
  const merge = /^Merge pull request #(\d+)\b/.exec(subject);
  if (merge) return { pr: Number(merge[1]), issues: [] };
  const trailing = /\(#(\d+)\)\s*$/.exec(subject);
  const pr = trailing ? Number(trailing[1]) : null;
  const issues = new Set<number>();
  for (const m of subject.matchAll(/#(\d+)/g)) {
    const n = Number(m[1]);
    if (n !== pr) issues.add(n);
  }
  for (const m of body.matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#(\d+)/gi)) {
    const n = Number(m[1]);
    if (n !== pr) issues.add(n);
  }
  return { pr, issues: [...issues].sort((a, b) => a - b) };
}

function parents(git: Git, sha: string): string[] {
  return git(["rev-list", "--parents", "-n", "1", sha]).split(" ").slice(1);
}

function readCommit(git: Git, sha: string, promotedBy: ReleaseCommit["promotedBy"]): ReleaseCommit {
  const [subject, ...bodyLines] = git(["show", "-s", "--format=%s%n%b", sha]).split("\n");
  const { pr, issues } = parseCommitMessage(subject, bodyLines.join("\n"));
  const files = git(["diff-tree", "--no-commit-id", "--name-only", "-r", "--root", sha])
    .split("\n")
    .filter(Boolean);
  return { sha, short: sha.slice(0, SHORT), subject, pr, issues, files, promotedBy };
}

/**
 * Every change commit in `from..to`, oldest first. On `staging` that is its first-parent
 * history (squash commits). A merge commit (a promotion on `main`, when `to` is a `main` commit)
 * is expanded into the commits it brought in that `from` lacks, so the same release lists the
 * same slices whichever branch it is read from.
 */
export function listRangeCommits(git: Git, from: string, to: string): ReleaseCommit[] {
  const out: ReleaseCommit[] = [];
  const seen = new Set<string>();
  const visit = (spec: string[], promotedBy: ReleaseCommit["promotedBy"], depth: number) => {
    const shas = git(["rev-list", "--first-parent", "--reverse", ...spec])
      .split("\n")
      .filter(Boolean);
    for (const sha of shas) {
      if (seen.has(sha)) continue;
      seen.add(sha);
      const ps = parents(git, sha);
      if (ps.length > 1 && depth < 3) {
        const [subject] = git(["show", "-s", "--format=%s", sha]).split("\n");
        const pr = parseCommitMessage(subject, "").pr;
        visit([`^${from}`, `^${ps[0]}`, ps[1]], promotedBy ?? { sha, pr }, depth + 1);
      } else {
        out.push(readCommit(git, sha, promotedBy));
      }
    }
  };
  visit([`${from}..${to}`], null, 0);
  return out;
}

/**
 * A commit the release file cannot cite: the docs commit that adds the release file itself.
 * It touches `releases/` and nothing else except the `CHANGELOG.md` line Gate 4 demands of every
 * PR into `staging` (deviation from R9's "only `releases/`", recorded in the build notes), and
 * the KMS-generated files: a release file carries front-matter, so `kms:check-generated` makes
 * the same commit re-index it. Without them no release-file PR could pass both `quality / kms`
 * and Gate 5 (#1816 RC-2).
 */
const RELEASE_COMMIT_EXTRAS: readonly string[] = ["CHANGELOG.md", ...GENERATED_ARTIFACTS];

export function isReleaseFileCommit(commit: Pick<ReleaseCommit, "files">): boolean {
  const touchesRelease = commit.files.some((f) => f.startsWith("releases/"));
  return (
    touchesRelease &&
    commit.files.every((f) => f.startsWith("releases/") || RELEASE_COMMIT_EXTRAS.includes(f))
  );
}

// ----------------------------------------------------------------- slices

const SLICE_FILE =
  /^specs\/(\d{4}-\d{2}-\d{2}-[^/]+)\/(?:plan|requirements|validation|build-notes)\.md$/;

export function slicesIn(files: string[]): string[] {
  return [
    ...new Set(files.map((f) => SLICE_FILE.exec(f)?.[1]).filter((s): s is string => !!s)),
  ].sort();
}

export type SliceInfo = {
  slice: string;
  trackingIssue: number | null;
  /** First line of each `R<n>.` requirement. */
  requirements: string[];
  checks: StagingCheck[];
  /** Test paths named anywhere in validation.md, with the requirement row that names them. */
  tests: { path: string; req: string | null }[];
  shaky: string | null;
};

/**
 * First line of each requirement. Slices write them as `R1. …`, `- **R1:** …`, or (older and
 * smaller slices) plain top-level bullets with no ID, which are the fallback.
 */
export function requirementLines(requirementsMd: string): string[] {
  const lines = requirementsMd.split(/\r?\n/);
  const numbered = lines.filter((l) => /^(?:[-*]\s+)?(?:\*\*)?R\d+[a-z]?(?:\*\*)?[.:)]/.test(l));
  const picked = numbered.length ? numbered : lines.filter((l) => /^[-*]\s+\S/.test(l));
  return picked.map((l) => l.replace(/^[-*]\s+/, "").trim());
}

function testsWithRows(validationMd: string): SliceInfo["tests"] {
  const found = new Map<string, string | null>();
  for (const line of validationMd.split(/\r?\n/)) {
    const req = /^\|\s*(R\d+[a-z]?)\s*\|/.exec(line)?.[1] ?? null;
    for (const path of testPathsIn(line)) {
      if (!found.has(path) || (found.get(path) === null && req)) found.set(path, req);
    }
  }
  return [...found].map(([path, req]) => ({ path, req }));
}

function show(git: Git, ref: string, path: string): string | null {
  return tryGit(git, ["show", `${ref}:${path}`]);
}

export function readSlice(git: Git, ref: string, slice: string): SliceInfo {
  const requirements = show(git, ref, `specs/${slice}/requirements.md`) ?? "";
  const validation = show(git, ref, `specs/${slice}/validation.md`) ?? "";
  const buildNotes = show(git, ref, `specs/${slice}/build-notes.md`) ?? "";
  const tracking = /Tracking issue #(\d+)/i.exec(`${requirements}\n${validation}\n${buildNotes}`);
  return {
    slice,
    trackingIssue: tracking ? Number(tracking[1]) : null,
    requirements: requirementLines(requirements),
    checks: parseStagingChecks(validation),
    tests: testsWithRows(validation),
    shaky: sectionBody(buildNotes, /^##\s+Known-shaky areas\s*$/i),
  };
}

// ------------------------------------------------------------ risky paths

export type RiskyPath = { path: string; reason: string };

const RISKY: { test: (p: string) => boolean; reason: string }[] = [
  { test: (p) => p.startsWith("prisma/migrations/"), reason: "database migration" },
  {
    test: (p) => p === "wrangler.toml" || /^workers\/[^/]+\/wrangler\.toml$/.test(p),
    reason: "Worker configuration",
  },
  { test: (p) => p.startsWith(".github/workflows/"), reason: "CI or deploy workflow" },
  {
    test: (p) => p === "lib/config.ts" || p.startsWith("lib/config/"),
    reason: "runtime configuration (lib/config)",
  },
];

export function riskyPaths(files: string[]): RiskyPath[] {
  const out: RiskyPath[] = [];
  for (const path of [...new Set(files)].sort()) {
    const rule = RISKY.find((r) => r.test(path));
    if (rule) out.push({ path, reason: rule.reason });
  }
  return out;
}

const DEP_FIELDS = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
] as const;

/** `name: old → new` for every dependency added, removed or re-pinned between two package.json texts. */
export function dependencyChanges(before: string | null, after: string | null): string[] {
  const parse = (t: string | null) => {
    try {
      return t ? (JSON.parse(t) as Record<string, Record<string, string> | undefined>) : {};
    } catch {
      return {};
    }
  };
  const a = parse(before);
  const b = parse(after);
  const out: string[] = [];
  for (const field of DEP_FIELDS) {
    const x = a[field] ?? {};
    const y = b[field] ?? {};
    for (const name of [...new Set([...Object.keys(x), ...Object.keys(y)])].sort()) {
      if (x[name] !== y[name])
        out.push(`${name} (${field}): ${x[name] ?? "none"} → ${y[name] ?? "removed"}`);
    }
  }
  return out;
}

/** Lines added to CHANGELOG.md between the two refs, without the diff markers. */
export function changelogAdded(git: Git, from: string, to: string): string[] {
  const diff = tryGit(git, ["diff", "--unified=0", from, to, "--", "CHANGELOG.md"]) ?? "";
  return diff
    .split("\n")
    .filter((l) => l.startsWith("+") && !l.startsWith("+++"))
    .map((l) => l.slice(1))
    .filter((l) => l.trim() !== "");
}

// ----------------------------------------------------------------- health

/**
 * The production commit, from what every production host's `/api/health` reports. Stops — never
 * guesses — when a host cannot be read or the hosts disagree (mid-deploy, or a failed job).
 */
export function resolveProductionCommit(
  reads: { host: string; commit: string | null }[],
): { ok: true; commit: string } | { ok: false; message: string } {
  const listing = reads.map((r) => `  ${r.host}: ${r.commit ?? "unreadable"}`).join("\n");
  if (reads.length === 0) return { ok: false, message: "no production hosts to read" };
  if (reads.some((r) => !r.commit)) {
    return {
      ok: false,
      message: `could not read /api/health on every production host:\n${listing}\nRe-run, or pass --from <sha>.`,
    };
  }
  const commits = new Set(reads.map((r) => r.commit!.slice(0, SHA_PREFIX)));
  if (commits.size > 1) {
    return {
      ok: false,
      message: `production hosts disagree on the deployed commit:\n${listing}\nWait for the deploy to settle, or pass --from <sha>.`,
    };
  }
  return { ok: true, commit: reads[0].commit! };
}

// ---------------------------------------------------------------- render

export type ReleaseData = {
  date: string;
  from: string;
  to: string;
  /** `https://github.com/<owner>/<repo>`, or null (fixtures, no remote). */
  repoUrl: string | null;
  commits: ReleaseCommit[];
  slices: Map<string, SliceInfo>;
  changelog: string[];
  risky: RiskyPath[];
  dependencies: string[];
  /** Test paths that do not exist at `to`. */
  missingTests: Set<string>;
};

/** Commits whose every file is documentation: nothing for a person to check on staging. */
const DOC_PATH =
  /^(docs\/|specs\/|kms\/|ARTIFACT_INDEX\.md$|CHANGELOG\.md$|README\.md$|AGENTS\.md$|CLAUDE\.md$|releases\/|app\/\(admin\)\/staff\/runbook\/docs\.ts$|\.claude\/commands\/)|\.mdx?$/;

export function isDocsOnly(commit: Pick<ReleaseCommit, "files">): boolean {
  return commit.files.length > 0 && commit.files.every((f) => DOC_PATH.test(f));
}

/**
 * The slices a commit delivers. A documentation-only commit that edits an older slice's files (a
 * post-ship note, a roadmap row) delivers nothing to check, so it brings no slice in.
 */
export function changeSlices(commit: Pick<ReleaseCommit, "files">): string[] {
  return isDocsOnly(commit) ? [] : slicesIn(commit.files);
}

const issueList = (ns: number[]) => (ns.length ? ns.map((n) => `#${n}`).join(", ") : "none");
const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");

function commitIssues(c: ReleaseCommit, slices: Map<string, SliceInfo>): number[] {
  const all = new Set(c.issues);
  for (const s of changeSlices(c)) {
    const t = slices.get(s)?.trackingIssue;
    if (t && t !== c.pr) all.add(t);
  }
  return [...all].sort((a, b) => a - b);
}

type NumberedCheck = { rc: string; slice: string; check: StagingCheck; issues: number[] };

function numberChecks(data: ReleaseData): NumberedCheck[] {
  const out: NumberedCheck[] = [];
  const done = new Set<string>();
  for (const c of data.commits) {
    for (const s of changeSlices(c)) {
      if (done.has(s)) continue;
      done.add(s);
      const info = data.slices.get(s);
      for (const check of info?.checks ?? []) {
        out.push({
          rc: `RC-${out.length + 1}`,
          slice: s,
          check,
          issues: check.covers.length ? check.covers : commitIssues(c, data.slices),
        });
      }
    }
  }
  return out;
}

export function renderReleaseNotes(template: string, data: ReleaseData): string {
  const short = (s: string) => s.slice(0, SHORT);
  const commitRef = (c: ReleaseCommit) => `${c.pr ? `#${c.pr} / ` : ""}\`${c.short}\``;
  const checks = numberChecks(data);
  const changeCommits = data.commits.filter((c) => !isReleaseFileCommit(c));

  // §1
  const summary = [
    `${TODO}: say in plain words what people will notice and what changes behind the scenes, one bullet per change. The changes in this range:`,
    "",
    ...changeCommits.map((c) => `- ${c.subject} (\`${c.short}\`)`),
    "",
    data.risky.some((r) => r.reason === "database migration")
      ? "Includes a database migration (section 10)."
      : "No database migration.",
  ].join("\n");

  // §2
  const resolved = changeCommits
    .map((c) => {
      const why = isDocsOnly(c) ? "Documentation." : `${TODO}: why`;
      return `| ${issueList(commitIssues(c, data.slices))} | ${commitRef(c)} | ${cell(c.subject)} | ${why} |`;
    })
    .join("\n");
  const requirementBlocks = [...data.slices.values()]
    .filter((s) => s.requirements.length)
    .map((s) =>
      [`**\`specs/${s.slice}/requirements.md\`**`, "", ...s.requirements.map((r) => `- ${r}`)].join(
        "\n",
      ),
    );
  const promoted = [
    ...new Map(
      data.commits.filter((c) => c.promotedBy).map((c) => [c.promotedBy!.sha, c.promotedBy!]),
    ).values(),
  ];
  const resolvedIssues = [
    resolved || `| — | — | No change commits in range | — |`,
    ...(promoted.length
      ? [
          "",
          `Promotion merges in the range: ${promoted.map((p) => `${p.pr ? `PR #${p.pr} ` : ""}\`${short(p.sha)}\``).join(", ")}.`,
        ]
      : []),
    ...(data.changelog.length
      ? ["", "### CHANGELOG lines added in this range", "", ...data.changelog]
      : []),
    ...(requirementBlocks.length
      ? ["", "### Requirements in this release", "", requirementBlocks.join("\n\n")]
      : []),
  ].join("\n");

  // §3-4
  const checksSummary = checks.length
    ? checks.map((n) => `| ${n.rc} | ${issueList(n.issues)} | ${cell(n.check.title)} |`).join("\n")
    : `| — | — | ${TODO}: no slice in this range has staging checks; name what a person should check |`;
  const stepBlocks = checks.map((n) =>
    [
      `### ${n.rc}: ${n.check.title}`,
      "",
      `From \`specs/${n.slice}/validation.md\` (${n.check.id}).`,
      "",
      n.check.body,
    ].join("\n"),
  );
  const uncheckedSlices = [...data.slices.values()].filter((s) => s.checks.length === 0);
  const uncheckedCommits = changeCommits.filter((c) => changeSlices(c).length === 0);
  const gaps = [
    ...uncheckedSlices.map(
      (s) =>
        `- \`specs/${s.slice}/\` has no staging checks. ${TODO}: write one, or say why none is needed.`,
    ),
    ...uncheckedCommits.map((c) =>
      isDocsOnly(c)
        ? `- \`${c.short}\` ${c.subject}: documentation only, covered by CI (\`quality / kms\`).`
        : `- \`${c.short}\` ${c.subject}: no slice folder. ${TODO}: name a staging check, or say why none is needed.`,
    ),
  ];
  const checksSteps =
    [
      ...stepBlocks,
      ...(gaps.length ? [["### Changes without a slice check", "", ...gaps].join("\n")] : []),
    ].join("\n\n") || `${TODO}: steps`;

  // §5
  const testRows: string[] = [];
  for (const s of data.slices.values()) {
    const issue = s.trackingIssue ? `#${s.trackingIssue}` : `\`${s.slice}\``;
    for (const t of s.tests) {
      const missing = data.missingTests.has(t.path)
        ? ` ${TODO}: not found at \`${short(data.to)}\``
        : "";
      const link =
        data.repoUrl && !missing
          ? `[\`${t.path}\`](${data.repoUrl}/blob/${short(data.to)}/${t.path})`
          : `\`${t.path}\``;
      testRows.push(`| ${issue} | ${t.req ?? "named in validation.md"} | ${link}${missing} |`);
    }
  }
  const testRefs =
    testRows.join("\n") || `| — | — | ${TODO}: no slice in this range names a test file |`;

  // §6
  const modules = moduleList(changeCommits.flatMap((c) => c.files));
  const regression = modules.length
    ? modules.map((m) => `| \`${m}\` | changed in this release | ${TODO} |`).join("\n")
    : "| — | documentation only | CI (`quality / kms`) |";

  // §7
  const testData = checks.length
    ? checks
        .map(
          (n) =>
            `| ${n.rc} | ${cell(n.check.prerequisites ?? "none stated")} | as stated in the check; never paste a password here |`,
        )
        .join("\n")
    : "| — | none | — |";

  // §8
  const shaky = [...data.slices.values()].filter((s) => s.shaky);
  const knownIssues = [
    `- ${TODO}: known issues and limitations, anything not validated independently, and anything deferred.`,
    ...(shaky.length
      ? [
          "",
          "Known-shaky areas from the build notes (starting points, not the answer):",
          "",
          ...shaky.map((s) => `**\`specs/${s.slice}/\`**\n\n${s.shaky}`),
        ]
      : []),
  ].join("\n");

  // §9
  const migrations = data.risky.filter((r) => r.reason === "database migration");
  const other = data.risky.filter((r) => r.reason !== "database migration");
  const impact = [
    `| Modules | ${modules.length ? modules.map((m) => `\`${m}\``).join(", ") : "documentation only"} |`,
    `| Flagged paths | ${data.risky.length ? data.risky.map((r) => `\`${r.path}\` (${r.reason})`).join("; ") : "none"} |`,
    `| User roles | ${TODO} |`,
    `| Integrations | ${TODO} |`,
    `| Data | ${migrations.length ? `${TODO}: what the migration changes` : "No migration."} |`,
    `| Dependencies | ${data.dependencies.length ? data.dependencies.map(cell).join("; ") : "None added or changed"} |`,
  ].join("\n");

  // §10
  const deployment = [
    `- **Database migrations:** ${migrations.length ? migrations.map((m) => `\`${m.path}\``).join(", ") + `. ${TODO}: is it safe for the old code to run against the migrated database during the deploy?` : "none."}`,
    `- **Configuration, workflows and infrastructure:** ${other.length ? other.map((r) => `\`${r.path}\` (${r.reason})`).join(", ") + `. ${TODO}: any secret or dashboard step before the deploy?` : "none."}`,
    `- **Dependencies:** ${data.dependencies.length ? data.dependencies.map((d) => `\`${d}\``).join(", ") : "none changed."}`,
    "- **Order:** after approval, `deploy` (aheed.merqify.com, srimart.merqify.com) and `deploy-afc` (www.aheedfoodcentre.co.uk) run side by side. Each builds, migrates, deploys, then checks routes.",
    "- **After release, check:**",
    "  1. `/api/health` on all three production sites reports the promotion's merge commit.",
    `  2. ${TODO}: one quick production check per change people will notice, never one that harms a real customer.`,
    `- **Rollback (owner):** ${TODO}: Cloudflare keeps the previous Worker version (dashboard → Worker → Deployments, or \`npx wrangler rollback --env production\` and \`--env afc-production\`). Say whether the old code runs safely on the new data, and which PR to revert on \`staging\` to make it permanent.`,
  ].join("\n");

  // §11
  const evidence = checks.length
    ? checks.map((n) => `- [ ] ${n.rc} ${n.check.title}`).join("\n")
    : `- [ ] ${TODO}: one box per staging check`;

  // Traceability
  const traceability = changeCommits
    .map((c) => {
      const slices = changeSlices(c);
      const req = slices.length
        ? slices.map((s) => `\`specs/${s}/requirements.md\``).join(", ")
        : isDocsOnly(c)
          ? "documentation"
          : TODO;
      const tests = slices.flatMap(
        (s) => data.slices.get(s)?.tests.map((t) => `\`${t.path}\``) ?? [],
      );
      const rcs = checks.filter((n) => slices.includes(n.slice)).map((n) => n.rc);
      return `| ${req} | ${issueList(commitIssues(c, data.slices))} | ${commitRef(c)} | ${tests.length ? tests.join(", ") : isDocsOnly(c) ? "`quality / kms`" : "none named"} | ${rcs.length ? rcs.join(", ") : "none"} | release issue | release run |`;
    })
    .join("\n");

  const values: Record<string, string> = {
    date: data.date,
    fromShort: short(data.from),
    toShort: short(data.to),
    compare: data.repoUrl
      ? `${data.repoUrl}/compare/${short(data.from)}...${short(data.to)}`
      : `\`git log ${short(data.from)}..${short(data.to)}\``,
    summary,
    resolvedIssues,
    checksSummary,
    checksSteps,
    testRefs,
    regression,
    testData,
    knownIssues,
    impact,
    deployment,
    evidence,
    traceability: traceability || "| — | — | — | — | — | — | — |",
  };

  return (
    template
      // The template's own usage comment names TODO(release) and would fail --check.
      .replace(/\n<!--[\s\S]*?-->\n/, "\n")
      .replace(/\{\{(\w+)\}\}/g, (whole, key: string) => values[key] ?? whole)
  );
}

/** `lib/auth.ts` → `lib`, `app/(storefront)/x/page.tsx` → `app/(storefront)`; documentation excluded. */
function moduleList(files: string[]): string[] {
  const out = new Set<string>();
  for (const f of files) {
    if (DOC_PATH.test(f) || f.startsWith("tests/") || /\.test\.tsx?$/.test(f)) continue;
    const parts = f.split("/");
    out.add(parts.length > 2 ? `${parts[0]}/${parts[1]}` : parts[0]);
  }
  return [...out].sort();
}

/** Everything the renderer needs, read from git. */
export function collectRelease(
  git: Git,
  opts: { from: string; to: string; date: string; repoUrl: string | null },
): ReleaseData {
  const from = git(["rev-parse", "--verify", `${opts.from}^{commit}`]);
  const to = git(["rev-parse", "--verify", `${opts.to}^{commit}`]);
  const commits = listRangeCommits(git, from, to);
  const changed = git(["diff", "--name-only", from, to]).split("\n").filter(Boolean);
  const slices = new Map<string, SliceInfo>();
  for (const s of new Set(commits.flatMap(changeSlices))) slices.set(s, readSlice(git, to, s));
  const missingTests = new Set<string>();
  for (const s of slices.values()) {
    for (const t of s.tests) if (!pathExistsAt(git, to, t.path)) missingTests.add(t.path);
  }
  return {
    date: opts.date,
    from,
    to,
    repoUrl: opts.repoUrl,
    commits,
    slices,
    changelog: changelogAdded(git, from, to),
    risky: riskyPaths(changed),
    dependencies: changed.includes("package.json")
      ? dependencyChanges(show(git, from, "package.json"), show(git, to, "package.json"))
      : [],
    missingTests,
  };
}

export function pathExistsAt(git: Git, ref: string, path: string): boolean {
  return tryGit(git, ["cat-file", "-e", `${ref}:${path}`]) !== null;
}

/** `https://github.com/MerQify/shoplocal` from an https or ssh remote URL, else null. */
export function repoUrlFromRemote(remote: string | null): string | null {
  if (!remote) return null;
  const m = /github\.com[:/]([^/]+)\/(.+?)(?:\.git)?$/.exec(remote.trim());
  return m ? `https://github.com/${m[1]}/${m[2]}` : null;
}

// ----------------------------------------------------------------- check

/**
 * Secret key names that must never be followed by a value in a release file (R11). The generic
 * suffixes catch new keys; the explicit names cover the ones without such a suffix.
 */
const SECRET_ASSIGNMENT =
  /\b((?:DATABASE_URL|DIRECT_URL|[A-Z][A-Z0-9_]*(?:SECRET|PASSWORD|TOKEN|API_KEY|ACCESS_KEY|PRIVATE_KEY)[A-Z0-9_]*))\s*[=:]\s*["']?([^\s"'`|<>]{4,})/g;

export type FrontMatterFields = {
  from: string | null;
  to: string | null;
  promotion: number | null;
  releaseIssue: number | null;
};

function fieldString(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}

export function releaseFrontMatter(text: string): FrontMatterFields {
  let data: Record<string, unknown> = {};
  try {
    data = matter(text).data;
  } catch {
    data = {};
  }
  const num = (v: unknown) => {
    const s = fieldString(v)?.replace(/^#/, "");
    return s && /^\d+$/.test(s) ? Number(s) : null;
  };
  return {
    from: fieldString(data.from),
    to: fieldString(data.to),
    promotion: num(data.promotion),
    releaseIssue: num(data["release-issue"]),
  };
}

/**
 * Why a release file is not ready (R7, R11); empty means it passes. `from`/`to` default to its
 * front-matter; CI passes `origin/main` and `HEAD` so the range is the promotion PR's own.
 */
export function checkReleaseFile(
  git: Git,
  text: string,
  overrides: { from?: string; to?: string } = {},
): string[] {
  const problems: string[] = [];
  const fm = releaseFrontMatter(text);

  if (text.includes(TODO)) {
    const count = text.split(TODO).length - 1;
    problems.push(`${count} ${TODO} marker(s) left to fill`);
  }
  if (fm.releaseIssue === null) problems.push("front-matter `release-issue` is empty");

  for (const m of text.matchAll(SECRET_ASSIGNMENT)) {
    problems.push(
      `a value follows the secret key ${m[1]}: remove it and name where the owner keeps it`,
    );
  }

  const fromRef = overrides.from ?? fm.from;
  const toRef = overrides.to ?? fm.to;
  if (!fromRef || !toRef) {
    problems.push("no range: front-matter `from` and `to` are required (or pass --from and --to)");
    return problems;
  }
  const from = tryGit(git, ["rev-parse", "--verify", `${fromRef}^{commit}`]);
  const to = tryGit(git, ["rev-parse", "--verify", `${toRef}^{commit}`]);
  if (!from || !to) {
    problems.push(`cannot resolve the range ${fromRef}..${toRef} in this clone (fetch it first)`);
    return problems;
  }

  for (const path of testPathsIn(text)) {
    if (!pathExistsAt(git, to, path))
      problems.push(`cites \`${path}\`, which does not exist at ${toRef}`);
  }

  for (const c of listRangeCommits(git, from, to)) {
    if (isReleaseFileCommit(c)) continue;
    if (!text.includes(c.sha.slice(0, SHA_PREFIX))) {
      problems.push(`omits commit ${c.short} (${c.subject})`);
    }
  }
  return problems;
}

// ----------------------------------------------------------------- issue

/** Release-issue body (R8): checkboxes per staging check, post-release checks, evidence, approval. */
export function renderIssueBody(text: string, releasePath: string, repoUrl: string | null): string {
  const checks = [...text.matchAll(/^###\s+(RC-\d+):\s*(.+?)\s*$/gm)].map(
    (m) => `- [ ] ${m[1]} ${m[2]}`,
  );
  const deployment = sectionBody(text, /^##\s+10\.\s/) ?? "";
  const after =
    /\*\*After release, check:\*\*([\s\S]*?)(?=\n-\s\*\*|$)/.exec(deployment)?.[1] ?? "";
  const postRelease = after
    .split("\n")
    .map((l) => /^\s*\d+\.\s+(.+)$/.exec(l)?.[1])
    .filter((l): l is string => !!l)
    .map((l) => `- [ ] ${l}`);
  const fm = releaseFrontMatter(text);
  const link = repoUrl ? `${repoUrl}/blob/staging/${releasePath}` : releasePath;
  return [
    `Release notes: ${link}${fm.to ? ` (staging \`${fm.to}\`)` : ""}`,
    "",
    "Testers: run each check on staging from the release notes' section 4. Tick a box when it passes, and add a comment with the date, your name, the result and a screenshot. For a failure, describe what you saw and don't tick.",
    "",
    "## Staging checks",
    "",
    ...(checks.length ? checks : ["- [ ] (no staging checks in the release notes)"]),
    "",
    "## Evidence",
    "",
    "| Check | Result | Tester | Date | Evidence |",
    "|---|---|---|---|---|",
    "",
    "## Approval",
    "",
    "The owner approves the production run started by merging the promotion PR → **Review deployments** → `production-release`, and pastes this issue's link in the approval comment. That approval is the sign-off.",
    "",
    "## After release",
    "",
    ...(postRelease.length
      ? postRelease
      : [
          "- [ ] `/api/health` on all three production sites reports the promotion's merge commit.",
        ]),
    "",
    "Close this issue when every post-release check is ticked.",
  ].join("\n");
}
