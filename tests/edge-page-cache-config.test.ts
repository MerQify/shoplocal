import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * #1969 R1/R2 — the Worker's entry is `worker.ts` (the edge page cache in front of OpenNext), and
 * every environment binds the version metadata that keys the cache per deploy. `version_metadata`
 * is a binding, so it is not inherited: an environment without it would silently bypass the cache,
 * because `lib/edge-page-cache.ts` treats a missing version id as ineligible.
 */

const toml = readFileSync("wrangler.toml", "utf8");

function tableBody(header: string): string | undefined {
  const at = toml.indexOf(`\n${header}\n`);
  if (at === -1) return undefined;
  return toml.slice(at + header.length + 2).split(/^\[/m)[0];
}

describe("wrangler.toml edge page cache wiring (#1969)", () => {
  it("uses worker.ts as main, with no environment overriding it", () => {
    const mains = toml.match(/^\s*main\s*=.*$/gm) ?? [];
    expect(mains).toEqual(['main = "worker.ts"']);
  });

  it.each([
    "[version_metadata]",
    "[env.staging.version_metadata]",
    "[env.production.version_metadata]",
    "[env.afc-staging.version_metadata]",
    "[env.afc-production.version_metadata]",
  ])("declares %s with the CF_VERSION_METADATA binding", (header) => {
    const body = tableBody(header);
    expect(body, `${header} missing`).toBeDefined();
    expect(body).toMatch(/^binding = "CF_VERSION_METADATA"$/m);
  });
});
