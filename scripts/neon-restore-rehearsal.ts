import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseEnvFile } from "./lib/env-file";
import { productionHostsUnder } from "./lib/e2e-db-guard";
import { normalizeHost } from "./lib/protected-hosts";
import {
  curlJson,
  defaultCurlRunner,
  TransportError,
  type CurlDeps,
  type HttpMethod,
} from "./lib/curl-json";

/**
 * Rehearse a Neon point-in-time restore on a staging project without touching the live
 * database. Run `npx tsx scripts/neon-restore-rehearsal.ts --help` for usage (#438).
 *
 * ## What it proves
 *
 * That a branch created "as of" a past moment really holds the past. The script:
 * 1. finds the newest `Session` row on the live (default) branch
 * 2. creates a branch as of 60 seconds before that row was written
 * 3. checks the row is absent there, that no `Session` row is newer than that moment, and that
 *    older rows ARE there (an empty branch would otherwise pass the first two checks)
 * 4. deletes the branch
 *
 * Staging signs in on every deploy (the post-deploy e2e suite), so a recent row is always there.
 * Every step is timed, because the runbook needs measured numbers, not expected ones.
 *
 * ## What it can never do
 *
 * - **Choose its project.** The two staging projects, their keys and their database URLs are
 *   written into `TARGETS` below. No argument names a project, a key or a URL.
 * - **Read a production key.** It reads `secrets/neon-staging.vars` only. Production vars files
 *   are read solely for their database hosts, which it refuses (`productionHostsUnder`).
 * - **Restore in place.** It only calls the request set in `ALLOWED_REQUESTS`: no restore, no
 *   reset and no default-branch change. It deletes only the branch id this run created, and does
 *   so even when the proof fails.
 * - **Write to the parent database.** Both database queries are reads.
 *
 * Keys, passwords and connection URIs are never printed, and error text is passed through
 * `redact` first.
 */

const NEON_API = "https://console.neon.tech/api/v2";
const NEON_VARS = "secrets/neon-staging.vars";
export const BRANCH_PREFIX = "rehearsal-438-";
export const LOOKBACK_MS = 60_000;
/** A branch point this close to the edge of the history window could age out mid-run. */
export const RETENTION_MARGIN_MS = 5 * 60_000;
export const OPERATION_POLL_MS = 3_000;
export const OPERATION_TIMEOUT_MS = 5 * 60_000;
const DB_ATTEMPTS = 4;

export type Target = {
  projectId: string;
  keyName: string;
  varsFile: string;
  urlKey: string;
};

export const TARGETS: Readonly<Record<string, Target>> = Object.freeze({
  shoplocal: {
    projectId: "bitter-rice-10528239",
    keyName: "NEON_API_KEY_SHOPLOCAL_STAGING",
    varsFile: "secrets/merqify-staging.vars",
    urlKey: "DIRECT_URL",
  },
  afc: {
    projectId: "damp-butterfly-04422747",
    keyName: "NEON_API_KEY_AFC_STAGING",
    varsFile: "secrets/afc-staging.vars",
    urlKey: "AFC_DIRECT_URL",
  },
});

/**
 * Every request the script may send, as method plus path pattern relative to the project (R12).
 * `curlJson` calls go through `neon()`, which refuses anything else before it reaches curl.
 */
export const ALLOWED_REQUESTS: readonly { method: HttpMethod; path: RegExp }[] = [
  { method: "GET", path: /^$/ },
  { method: "GET", path: /^\/endpoints$/ },
  { method: "GET", path: /^\/branches$/ },
  { method: "POST", path: /^\/branches$/ },
  { method: "GET", path: /^\/branches\/br-[a-z0-9-]+$/ },
  { method: "GET", path: /^\/operations\/[a-z0-9-]+$/ },
  { method: "GET", path: /^\/connection_uri\?[^/]+$/ },
  { method: "DELETE", path: /^\/branches\/br-[a-z0-9-]+$/ },
];

const USAGE = `Rehearse a Neon point-in-time branch on a STAGING project (#438). Never restores in place.

Usage:
  npx tsx scripts/neon-restore-rehearsal.ts --target shoplocal|afc

Targets (fixed; no argument can change them):
${Object.entries(TARGETS)
  .map(
    ([n, t]) =>
      `  ${n.padEnd(10)} project ${t.projectId}, key ${t.keyName}, ${t.urlKey} from ${t.varsFile}`,
  )
  .join("\n")}

Key file: ${NEON_VARS}. Production keys are never read.`;

// ---- Arguments --------------------------------------------------------------------------------

export type Parsed =
  { mode: "help" } | { mode: "run"; target: string } | { mode: "error"; message: string };

export function parseArgs(argv: string[]): Parsed {
  if (argv.length === 0 || argv.includes("--help") || argv.includes("-h")) return { mode: "help" };
  if (argv.length !== 2 || argv[0] !== "--target")
    return { mode: "error", message: "usage: --target shoplocal|afc (no other arguments)" };
  if (!Object.hasOwn(TARGETS, argv[1]))
    return {
      mode: "error",
      message: `unknown target "${argv[1]}". Allowed: ${Object.keys(TARGETS).join(", ")}`,
    };
  return { mode: "run", target: argv[1] };
}

// ---- Redaction --------------------------------------------------------------------------------

/** Strips anything credential-shaped from text before it is printed (R13). */
export function redact(text: string, secrets: string[] = []): string {
  let out = text
    .replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, "<connection-uri>")
    .replace(/napi_[A-Za-z0-9]+/g, "<neon-key>");
  for (const s of secrets) if (s) out = out.split(s).join("<secret>");
  return out;
}

// ---- Dependencies -----------------------------------------------------------------------------

export type SessionRow = { id: string; createdAt: Date };

/** The only database access, and all of it is reads. */
export type Db = {
  newestSession(): Promise<SessionRow | null>;
  sessionExists(id: string): Promise<boolean>;
  countSessionsAfter(t: Date): Promise<number>;
  countSessionsAtOrBefore(t: Date): Promise<number>;
  close(): Promise<void>;
};

export type Deps = CurlDeps & {
  out: (line: string) => void;
  err: (line: string) => void;
  now: () => number;
  readVars: (path: string) => Record<string, string> | null;
  productionHosts: () => Set<string>;
  openDb: (url: string) => Db;
};

// ---- Neon API ---------------------------------------------------------------------------------

export class RefusedError extends Error {}

type Ctx = { deps: Deps; key: string; projectId: string };

export function isAllowed(method: HttpMethod, path: string): boolean {
  return ALLOWED_REQUESTS.some((r) => r.method === method && r.path.test(path));
}

async function neon(
  ctx: Ctx,
  method: HttpMethod,
  path: string,
  body?: unknown,
  retry: boolean | "before-send" = true,
): Promise<unknown> {
  if (!isAllowed(method, path))
    throw new RefusedError(`refusing a request outside the allowed set: ${method} ${path}`);
  const r = await curlJson(ctx.deps, {
    method,
    url: `${NEON_API}/projects/${ctx.projectId}${path}`,
    token: ctx.key,
    body,
    retry,
  });
  if (r.status < 200 || r.status >= 300) {
    const msg = (r.json as { message?: string } | null)?.message ?? r.text.slice(0, 200);
    throw new Error(
      `Neon ${method} ${path.split("?")[0]} failed (HTTP ${r.status}): ${redact(msg, [ctx.key])}`,
    );
  }
  return r.json;
}

type Branch = { id: string; name: string; default?: boolean; current_state?: string };

// ---- The rehearsal ----------------------------------------------------------------------------

export function branchName(target: string, at: Date): string {
  const stamp = at
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "");
  return `${BRANCH_PREFIX}${target}-${stamp}`;
}

/** The branch point: 60 seconds before the newest row (R11). */
export function branchPoint(row: SessionRow): Date {
  return new Date(row.createdAt.getTime() - LOOKBACK_MS);
}

async function withDbRetry<T>(deps: Deps, what: string, f: () => Promise<T>): Promise<T> {
  let last: unknown;
  for (let i = 1; i <= DB_ATTEMPTS; i++) {
    try {
      return await f();
    } catch (e) {
      last = e;
      if (i < DB_ATTEMPTS) {
        deps.err(
          `${what}: attempt ${i} failed (${redact(String((e as Error)?.message ?? e)).slice(0, 160)}); retrying`,
        );
        await deps.sleep(3_000);
      }
    }
  }
  throw last;
}

async function waitForOperations(ctx: Ctx, ids: string[]): Promise<void> {
  const start = ctx.deps.now();
  for (const id of ids) {
    for (;;) {
      const r = (await neon(ctx, "GET", `/operations/${id}`)) as {
        operation?: { status?: string };
      };
      const s = r.operation?.status;
      if (s === "finished") break;
      if (s === "failed" || s === "error" || s === "cancelled")
        throw new Error(`Neon operation ${id} ended as ${s}`);
      if (ctx.deps.now() - start > OPERATION_TIMEOUT_MS)
        throw new Error(
          `Neon operation ${id} not finished after ${OPERATION_TIMEOUT_MS / 60_000} minutes`,
        );
      await ctx.deps.sleep(OPERATION_POLL_MS);
    }
  }
}

type Step = { name: string; ms: number };

export async function rehearse(target: string, deps: Deps): Promise<number> {
  const t = TARGETS[target];
  const runStart = deps.now();
  const steps: Step[] = [];
  let mark = runStart;
  const step = (name: string) => {
    const now = deps.now();
    steps.push({ name, ms: now - mark });
    deps.out(`  ${name}: ${((now - mark) / 1000).toFixed(1)}s`);
    mark = now;
  };

  // Credentials and the database URL, from their fixed files only (R9, R10).
  const keys = deps.readVars(NEON_VARS);
  const key = keys?.[t.keyName]?.trim();
  if (!key) {
    deps.err(`${t.keyName} is missing or empty in ${NEON_VARS}`);
    return 2;
  }
  const dbVars = deps.readVars(t.varsFile);
  const url = dbVars?.[t.urlKey]?.trim();
  if (!url) {
    deps.err(`${t.urlKey} is missing or empty in ${t.varsFile}`);
    return 2;
  }
  const host = normalizeHost(url);
  if (!host) {
    deps.err(`${t.urlKey} in ${t.varsFile} has no readable host`);
    return 2;
  }
  if (deps.productionHosts().has(host)) {
    deps.err(`Refusing: ${host} is a production database host. Nothing created.`);
    return 2;
  }
  const ctx: Ctx = { deps, key, projectId: t.projectId };
  const fail = (e: unknown) => deps.err(redact(e instanceof Error ? e.message : String(e), [key]));

  deps.out(`Neon restore rehearsal: target ${target}, project ${t.projectId}, host ${host}`);
  let created: Branch | null = null;
  let proofPassed = false;
  try {
    // The URL's host has to be an endpoint of THIS project (R10).
    const eps = (await neon(ctx, "GET", "/endpoints")) as { endpoints?: { host: string }[] };
    const hosts = new Set(
      (eps.endpoints ?? []).map((e) => normalizeHost(`postgresql://x@${e.host}/d`)),
    );
    if (!hosts.has(host)) {
      deps.err(`Refusing: ${host} is not an endpoint of project ${t.projectId}. Nothing created.`);
      return 2;
    }
    const proj = (await neon(ctx, "GET", "")) as {
      project?: { history_retention_seconds?: number };
    };
    const retentionS = proj.project?.history_retention_seconds ?? 0;
    const branches = (await neon(ctx, "GET", "/branches")) as { branches?: Branch[] };
    const parent = (branches.branches ?? []).find((b) => b.default);
    if (!parent) throw new Error("the project has no default branch");
    deps.out(
      `History retention: ${retentionS}s (${(retentionS / 3600).toFixed(1)}h). Parent branch ${parent.id}.`,
    );
    step("read project");

    // Step 1-3: the newest Session row on the parent, read-only, and the branch point.
    const parentDb = deps.openDb(url);
    let newest: SessionRow | null;
    try {
      newest = await withDbRetry(deps, "parent read", () => parentDb.newestSession());
    } finally {
      await parentDb.close();
    }
    if (!newest) {
      deps.err(
        "The parent has no Session rows: sign in on the staging host and re-run. Nothing created.",
      );
      return 1;
    }
    const T = branchPoint(newest);
    deps.out(
      `Newest Session row ${newest.id} at ${newest.createdAt.toISOString()}; branch point T = ${T.toISOString()}`,
    );
    if (deps.now() - T.getTime() > retentionS * 1000 - RETENTION_MARGIN_MS) {
      deps.err(
        "T is outside (or too close to the edge of) the history window: sign in on the staging host and re-run. Nothing created.",
      );
      return 1;
    }
    step("read parent");

    // Step 4: create the branch. A POST is never blindly retried: after a transport failure,
    // look for the branch by its unique name before giving up.
    const name = branchName(target, new Date(deps.now()));
    const body = {
      branch: { name, parent_id: parent.id, parent_timestamp: T.toISOString() },
      endpoints: [{ type: "read_only" }],
    };
    let resp: { branch?: Branch; endpoints?: { id: string }[]; operations?: { id: string }[] };
    try {
      resp = (await neon(ctx, "POST", "/branches", body, "before-send")) as typeof resp;
    } catch (e) {
      if (!(e instanceof TransportError)) throw e;
      deps.err("The branch POST hit a transport failure; checking whether it landed...");
      const again = (await neon(ctx, "GET", "/branches")) as { branches?: Branch[] };
      const found = (again.branches ?? []).find((b) => b.name === name);
      if (!found) throw e;
      resp = { branch: found };
    }
    if (!resp.branch?.id) throw new Error("Neon did not return the new branch's id");
    created = resp.branch;
    deps.out(`Created branch ${created.name} (${created.id}) as of ${T.toISOString()}`);
    step("create branch");

    // Step 5: wait for it.
    await waitForOperations(
      ctx,
      (resp.operations ?? []).map((o) => o.id),
    );
    let endpointId = resp.endpoints?.[0]?.id;
    if (!endpointId) {
      const all = (await neon(ctx, "GET", "/endpoints")) as {
        endpoints?: { id: string; branch_id: string }[];
      };
      endpointId = all.endpoints?.find((e) => e.branch_id === created!.id)?.id;
    }
    if (!endpointId) throw new Error("the new branch has no endpoint");
    step("branch ready");

    // Step 6-7: read the branch and prove it holds the past.
    const u = new URL(url);
    const qs = new URLSearchParams({
      branch_id: created.id,
      endpoint_id: endpointId,
      database_name: decodeURIComponent(u.pathname.replace(/^\//, "")),
      role_name: decodeURIComponent(u.username),
      pooled: "false",
    });
    const cu = (await neon(ctx, "GET", `/connection_uri?${qs.toString()}`)) as { uri?: string };
    if (!cu.uri) throw new Error("Neon returned no connection URI for the branch");
    const branchDb = deps.openDb(cu.uri);
    let rowPresent: boolean;
    let newer: number;
    let older: number;
    try {
      rowPresent = await withDbRetry(deps, "branch read", () => branchDb.sessionExists(newest.id));
      newer = await withDbRetry(deps, "branch read", () => branchDb.countSessionsAfter(T));
      older = await withDbRetry(deps, "branch read", () => branchDb.countSessionsAtOrBefore(T));
    } finally {
      await branchDb.close();
    }
    deps.out(
      `On the branch: newest parent row present = ${rowPresent}; Session rows newer than T = ${newer}; at or before T = ${older}`,
    );
    proofPassed = !rowPresent && newer === 0 && older > 0;
    deps.out(
      proofPassed
        ? "PROOF PASSED: the branch holds the state as of T."
        : "PROOF FAILED: the branch is not the past state.",
    );
    step("prove past state");
  } catch (e) {
    fail(e);
  } finally {
    // Step 8: always delete the branch this run created, and only that one (R12).
    if (created) {
      try {
        await neon(ctx, "DELETE", `/branches/${created.id}`);
        const after = (await neon(ctx, "GET", "/branches")) as { branches?: Branch[] };
        const left = (after.branches ?? []).filter((b) => b.id === created!.id);
        if (left.length > 0 && left.some((b) => b.current_state !== "deleting"))
          throw new Error(`branch ${created.id} is still listed after DELETE`);
        deps.out(`Deleted branch ${created.name}.`);
        step("delete branch");
      } catch (e) {
        fail(e);
        deps.err(`Branch ${created.id} may still exist: delete it in the Neon console.`);
        proofPassed = false;
      }
    }
  }
  const total = ((deps.now() - runStart) / 1000).toFixed(1);
  deps.out(
    `Total: ${total}s. Steps: ${steps.map((s) => `${s.name} ${(s.ms / 1000).toFixed(1)}s`).join(", ")}`,
  );
  return proofPassed ? 0 : 1;
}

export async function run(argv: string[], deps: Deps): Promise<number> {
  const parsed = parseArgs(argv);
  if (parsed.mode === "help") {
    deps.out(USAGE);
    return 0;
  }
  if (parsed.mode === "error") {
    deps.err(parsed.message);
    return 2;
  }
  return rehearse(parsed.target, deps);
}

// ---- Real dependencies ------------------------------------------------------------------------

async function prismaDb(url: string): Promise<Db> {
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaNeon } = await import("@prisma/adapter-neon");
  const prisma = new PrismaClient({ adapter: new PrismaNeon({ connectionString: url }) });
  return {
    newestSession: () =>
      prisma.session.findFirst({
        orderBy: { createdAt: "desc" },
        select: { id: true, createdAt: true },
      }),
    sessionExists: async (id) => (await prisma.session.count({ where: { id } })) > 0,
    countSessionsAfter: (t) => prisma.session.count({ where: { createdAt: { gt: t } } }),
    countSessionsAtOrBefore: (t) => prisma.session.count({ where: { createdAt: { lte: t } } }),
    close: () => prisma.$disconnect(),
  };
}

/** Lazily opened, so a refusal before any query never loads Prisma. */
function lazyDb(url: string): Db {
  let db: Promise<Db> | null = null;
  const get = () => (db ??= prismaDb(url));
  return {
    newestSession: async () => (await get()).newestSession(),
    sessionExists: async (id) => (await get()).sessionExists(id),
    countSessionsAfter: async (t) => (await get()).countSessionsAfter(t),
    countSessionsAtOrBefore: async (t) => (await get()).countSessionsAtOrBefore(t),
    close: async () => {
      if (db) await (await db).close();
    },
  };
}

const defaultDeps: Deps = {
  runner: defaultCurlRunner,
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  out: (l) => console.log(l),
  err: (l) => console.error(l),
  now: () => Date.now(),
  readVars: (p) => (existsSync(p) ? parseEnvFile(p) : null),
  productionHosts: () => productionHostsUnder(process.cwd()),
  openDb: lazyDb,
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  run(process.argv.slice(2), defaultDeps).then((code) => process.exit(code));
}
