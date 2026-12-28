import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it, afterEach } from "vitest";

/**
 * #437 R1 — `/api/health/live` answers without ever reaching a database. The scheduler requests it on
 * every production host every 4 minutes, so one database import here would keep Neon awake all day.
 * The import walk follows local (`@/` and relative) modules transitively, so a database reached
 * through a helper fails too.
 */

const ROUTE = "app/api/health/live/route.ts";
const FORBIDDEN = [/^@\/lib\/db(\/|$)/, /^@prisma\/client/, /^@\/lib\/reference(\/|$)/];

function specifiers(file: string): string[] {
  const src = readFileSync(file, "utf8");
  return [...src.matchAll(/^\s*(?:import|export)[^"']*from\s+["']([^"']+)["']/gm)].map((m) => m[1]);
}

function resolveLocal(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = spec.slice(2);
  else if (spec.startsWith(".")) base = new URL(spec, `file:///${from}`).pathname.slice(1);
  else return null;
  for (const candidate of [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`]) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

function walk(file: string, seen = new Set<string>()): string[] {
  if (seen.has(file)) return [];
  seen.add(file);
  const found: string[] = [];
  for (const spec of specifiers(file)) {
    found.push(spec);
    const local = resolveLocal(file, spec);
    if (local) found.push(...walk(local, seen));
  }
  return found;
}

describe("/api/health/live (R1)", () => {
  const original = process.env.GIT_COMMIT_SHA;
  afterEach(() => {
    if (original === undefined) delete process.env.GIT_COMMIT_SHA;
    else process.env.GIT_COMMIT_SHA = original;
  });

  it("returns 200 with status ok and the deployed commit", async () => {
    process.env.GIT_COMMIT_SHA = "abc1234";
    const { GET } = await import("@/app/api/health/live/route");
    const res = GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", commit: "abc1234" });
  });

  it("returns commit null when unset", async () => {
    delete process.env.GIT_COMMIT_SHA;
    const { GET } = await import("@/app/api/health/live/route");
    expect(await GET().json()).toEqual({ status: "ok", commit: null });
  });

  it("reaches no database, directly or through a local module", () => {
    const all = walk(ROUTE);
    expect(all.length).toBeGreaterThan(0);
    for (const spec of all) {
      for (const pattern of FORBIDDEN)
        expect(spec, `${ROUTE} reaches ${spec}`).not.toMatch(pattern);
    }
  });
});
