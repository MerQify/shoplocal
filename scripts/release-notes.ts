/**
 * `npm run release:notes` — release notes for a `staging` → `main` promotion (gate 5, #1806).
 *
 *   npm run release:notes                         draft releases/<date>-<sha>.md
 *     [--from <sha>] [--to <ref>] [--stdout]      (from: production's /api/health; to: origin/staging)
 *   npm run release:notes -- --check <file>       exit 1 until the file is ready (R7)
 *     [--from <ref>] [--to <ref>]                 (CI passes origin/main and HEAD)
 *   npm run release:notes -- --issue <file>       print the release-issue body (R8)
 *
 * The logic lives in `release-notes-lib.ts`; this file only reads arguments, the network (the
 * health reads) and the filesystem. Creating the release issue stays a visible `gh issue create`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { ROOT } from "../kms/schema/repo";
import {
  checkReleaseFile,
  collectRelease,
  gitIn,
  renderIssueBody,
  renderReleaseNotes,
  repoUrlFromRemote,
  resolveProductionCommit,
} from "./release-notes-lib";

/**
 * The hosts each production deploy job serves (`deploy`, `deploy-afc`). They must all report the
 * same commit before a range can start from it.
 */
const PRODUCTION_HOSTS = ["aheed.merqify.com", "srimart.merqify.com", "www.aheedfoodcentre.co.uk"];

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

async function readHealth(host: string): Promise<string | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`https://${host}/api/health`, {
        headers: { accept: "application/json" },
      });
      if (res.ok) {
        const body = (await res.json()) as { commit?: unknown };
        if (typeof body.commit === "string" && body.commit) return body.commit;
      }
    } catch {
      // a reset connection is retried; a host that never answers is reported as unreadable
    }
  }
  return null;
}

function today(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function draft(): Promise<number> {
  const git = gitIn(ROOT);
  let from = arg("--from");
  if (!from) {
    const reads = await Promise.all(
      PRODUCTION_HOSTS.map(async (host) => ({ host, commit: await readHealth(host) })),
    );
    const resolved = resolveProductionCommit(reads);
    if (!resolved.ok) {
      console.error(resolved.message);
      return 1;
    }
    from = resolved.commit;
    console.error(`production is at ${from} on all ${reads.length} hosts`);
  }
  const to = arg("--to") ?? "origin/staging";

  let remote: string | null = null;
  try {
    remote = git(["remote", "get-url", "origin"]);
  } catch {
    remote = null;
  }

  let data;
  try {
    data = collectRelease(git, { from, to, date: today(), repoUrl: repoUrlFromRemote(remote) });
  } catch (e) {
    console.error(`cannot read the range ${from}..${to}: ${(e as Error).message.split("\n")[0]}`);
    console.error("Fetch first (git fetch origin), or check the refs.");
    return 1;
  }
  const template = readFileSync(join(ROOT, "specs", "templates", "release-notes.md"), "utf8");
  const text = renderReleaseNotes(template, data);

  if (process.argv.includes("--stdout")) {
    process.stdout.write(text);
    return 0;
  }
  const dir = join(ROOT, "releases");
  const file = join(dir, `${data.date}-${data.to.slice(0, 7)}.md`);
  if (existsSync(file)) {
    console.error(`${relative(ROOT, file)} already exists; edit it, or delete it to start again.`);
    return 1;
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, text);
  const todos = text.split("TODO(release)").length - 1;
  console.log(
    `wrote ${relative(ROOT, file).replace(/\\/g, "/")}: ${data.commits.length} commit(s), ${todos} TODO(release) to fill`,
  );
  return 0;
}

function check(file: string): number {
  if (!existsSync(file)) {
    console.error(`no such file: ${file}`);
    return 2;
  }
  const problems = checkReleaseFile(gitIn(ROOT), readFileSync(file, "utf8"), {
    from: arg("--from"),
    to: arg("--to"),
  });
  if (problems.length === 0) {
    console.log(`✓ ${file} is ready`);
    return 0;
  }
  console.error(`✘ ${file} is not ready:`);
  for (const p of problems) console.error(`  - ${p}`);
  return 1;
}

function issue(file: string): number {
  if (!existsSync(file)) {
    console.error(`no such file: ${file}`);
    return 2;
  }
  let remote: string | null = null;
  try {
    remote = gitIn(ROOT)(["remote", "get-url", "origin"]);
  } catch {
    remote = null;
  }
  const rel = relative(ROOT, join(process.cwd(), file)).replace(/\\/g, "/");
  process.stdout.write(
    renderIssueBody(readFileSync(file, "utf8"), rel, repoUrlFromRemote(remote)) + "\n",
  );
  return 0;
}

async function main(): Promise<number> {
  const checkFile = arg("--check");
  if (checkFile) return check(checkFile);
  const issueFile = arg("--issue");
  if (issueFile) return issue(issueFile);
  return draft();
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
