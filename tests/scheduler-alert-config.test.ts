import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseProbeUrls } from "../workers/scheduler/src/alerts";

/**
 * #437 R4, R15, R16 — every deployed scheduler environment carries the alerting config, all four
 * name one and the same alert address, and the crons are unchanged (no new Cron Trigger).
 */

const TOML = readFileSync("workers/scheduler/wrangler.toml", "utf8");
const ENVS = ["staging", "production", "afc-staging", "afc-production"] as const;

/** The body of one `[header]` table, up to the next table header. */
function table(header: string): string {
  const at = TOML.indexOf(`${header}\n`);
  expect(at, header).toBeGreaterThan(-1);
  return TOML.slice(at + header.length).split(/^\[/m)[0];
}

function value(block: string, key: string): string | undefined {
  return new RegExp(`^${key} = "([^"]*)"$`, "m").exec(block)?.[1];
}

const EXPECTED_PROBES: Record<(typeof ENVS)[number], string[]> = {
  production: [
    "https://aheed.merqify.com/api/health/live",
    "https://srimart.merqify.com/api/health/live",
  ],
  "afc-production": ["https://www.aheedfoodcentre.co.uk/api/health/live"],
  staging: [
    "https://aheed-staging.merqify.com/api/health/live",
    "https://srimart-staging.merqify.com/api/health/live",
  ],
  "afc-staging": ["https://staging.aheedfoodcentre.co.uk/api/health/live"],
};

describe("scheduler alert config (#437)", () => {
  it("R4: each environment probes exactly its hosts, one URL per hostname", () => {
    for (const env of ENVS) {
      const raw = value(table(`[env.${env}.vars]`), "ALERT_PROBE_URLS");
      expect(raw, env).toBeDefined();
      expect(
        parseProbeUrls(raw).map((u) => u.href),
        env,
      ).toEqual(EXPECTED_PROBES[env]);
    }
  });

  it("R15: each environment has the ALERT_EMAIL binding, sender, environment and one address", () => {
    const addresses = new Set<string>();
    for (const env of ENVS) {
      const vars = table(`[env.${env}.vars]`);
      const binding = table(`[[env.${env}.send_email]]`);
      expect(binding, env).toMatch(/^name = "ALERT_EMAIL"$/m);
      const destination = value(binding, "destination_address");
      expect(destination, `${env} destination_address`).toMatch(/^[^@\s]+@[^@\s]+$/);
      expect(value(vars, "ALERT_EMAIL_TO"), `${env} ALERT_EMAIL_TO`).toBe(destination);
      expect(value(vars, "ALERT_EMAIL_FROM"), env).toBe("no-reply@merqify.com");
      expect(value(vars, "ALERT_ENVIRONMENT"), env).toBe(
        env.endsWith("staging") ? "staging" : "production",
      );
      addresses.add(destination as string);
    }
    expect([...addresses]).toHaveLength(1);
  });

  it("R16: every environment keeps exactly the three existing crons", () => {
    for (const env of ENVS) {
      const crons = /^crons = (\[.*\])$/m.exec(table(`[env.${env}.triggers]`))?.[1];
      expect(JSON.parse(crons as string), env).toEqual([
        "*/15 * * * *",
        "0 3 * * *",
        "*/4 * * * *",
      ]);
    }
  });
});
