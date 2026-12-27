import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { unstable_readConfig } from "wrangler";

/**
 * #246 — every Worker config keeps persisted logs, in every environment.
 *
 * Until #246 the scheduler, inbound-email and internal-docs Workers kept no logs at all
 * (`observability: null` on every deployed environment), so #437's alert cron would have run on a
 * Worker whose own failures left no record. This test finds every tracked `wrangler.toml` itself —
 * no allowlist, so a new Worker is covered the day it is added — and asks wrangler's own config
 * reader for the RESOLVED settings, because `[observability]` inheritance into `[env.*]` is
 * wrangler's rule: a text match would pass a file whose `[env.production.observability]` turned
 * logging off. `unstable_readConfig` is marked unstable; if an upgrade removes it this fails loudly,
 * which is the safe direction.
 */

const configs = execFileSync("git", ["ls-files", "--", "*wrangler.toml"], { encoding: "utf8" })
  .split("\n")
  .map((l) => l.trim())
  .filter((l) => l !== "" && !l.split("/").includes("node_modules"));

/** `[env.<name>]` headers (not `[env.<name>.vars]` or `[[env.<name>.routes]]`). */
function declaredEnvs(toml: string): string[] {
  const names = new Set<string>();
  for (const m of toml.matchAll(/^\[env\.([A-Za-z0-9_-]+)\]\s*$/gm)) names.add(m[1]);
  return [...names];
}

const cases = configs.flatMap((file) =>
  [undefined, ...declaredEnvs(readFileSync(file, "utf8"))].map((env) => ({
    file,
    env,
    label: `${file} [${env ?? "top level"}]`,
  })),
);

describe("persisted Workers Logs on every Worker config (#246)", () => {
  it("finds every Worker config (at least the five known on 2026-12-26)", () => {
    expect(configs.length).toBeGreaterThanOrEqual(5);
  });

  it.each(cases)("$label keeps persisted logs", ({ file, env, label }) => {
    const obs = unstable_readConfig({ config: file, env }, { hideWarnings: true }).observability;
    expect(obs?.enabled, `${label}: observability.enabled must be true`).toBe(true);
    expect(obs?.logs?.enabled, `${label}: observability.logs.enabled is false`).not.toBe(false);
    expect(obs?.logs?.persist, `${label}: observability.logs.persist is false`).not.toBe(false);
    for (const rate of [obs?.head_sampling_rate, obs?.logs?.head_sampling_rate]) {
      if (rate !== undefined)
        expect(rate, `${label}: head_sampling_rate must be > 0`).toBeGreaterThan(0);
    }
  });
});
