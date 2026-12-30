import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { CurlResult } from "../scripts/query-worker-logs";
import {
  SITE_DOWN_PATH,
  kvPut,
  patchedBindings,
  readBackProblem,
  siteDownUrls,
  siteRehearsal,
  stagingTarget,
  type Binding,
  type Deps,
} from "../scripts/verify-alerting";

/**
 * #437 R17, R18 (amended at Ship) — the staging rehearsals write KV and the scheduler's settings with
 * curl. These tests pin what is sent; no network is touched.
 */

const TOML = readFileSync("workers/scheduler/wrangler.toml", "utf8");
const CREDS = { token: "tok-secret", accountId: "acct" };
const COMMITTED =
  "https://aheed-staging.merqify.com/api/health/live,https://srimart-staging.merqify.com/api/health/live";

const BINDINGS: Binding[] = [
  {
    name: "ALERT_EMAIL",
    type: "send_email",
    destination_address: "info-merqifyhub@googlegroups.com",
  },
  { name: "ALERT_PROBE_URLS", type: "plain_text", text: COMMITTED },
  { name: "JOB_INVOCATION_TOKEN", type: "secret_text" },
  { name: "JOB_SIGNALS", type: "kv_namespace", namespace_id: "20aab8dee7f342809679d36f1d96fc6c" },
];

type Call = { args: string[]; stdin: string };

/** A curl double: answers each call from `replies` in order and records what was sent. */
function fakeDeps(replies: unknown[]): { deps: Deps; calls: Call[] } {
  const calls: Call[] = [];
  const deps: Deps = {
    runner: (args, stdin): CurlResult => {
      calls.push({ args, stdin });
      const reply = replies.shift();
      return { code: 0, stdout: JSON.stringify(reply), stderr: "" };
    },
    sleep: async () => {},
  };
  return { deps, calls };
}

const ok = (result: unknown) => ({ success: true, errors: [], result });
const noFile = () => ({ path: "settings.json", remove: () => {} });

describe("verify-alerting target (#437 R17, R18)", () => {
  it("reads the staging Worker, namespace and committed probe list", () => {
    expect(stagingTarget(TOML, "staging")).toEqual({
      workerName: "aheed-scheduler-staging",
      namespaceId: "20aab8dee7f342809679d36f1d96fc6c",
      probeUrls: COMMITTED,
    });
    expect(stagingTarget(TOML, "afc-staging").workerName).toBe("afc-scheduler-staging");
  });

  it("refuses any production section", () => {
    expect(() => stagingTarget(TOML, "production")).toThrow(/refused/);
    expect(() => stagingTarget(TOML, "afc-production")).toThrow(/refused/);
  });

  it("replaces only the first URL's path with the 404 path", () => {
    expect(siteDownUrls(COMMITTED)).toBe(
      `https://aheed-staging.merqify.com${SITE_DOWN_PATH},https://srimart-staging.merqify.com/api/health/live`,
    );
  });
});

describe("verify-alerting bindings (#437 R18)", () => {
  it("changes ALERT_PROBE_URLS, keeps every other binding, and sends secrets as inherit", () => {
    const out = patchedBindings(BINDINGS, "x");
    expect(out.map((b) => b.name)).toEqual(BINDINGS.map((b) => b.name));
    expect(out[0]).toEqual(BINDINGS[0]);
    expect(out[1]).toEqual({ name: "ALERT_PROBE_URLS", type: "plain_text", text: "x" });
    expect(out[2]).toEqual({ name: "JOB_INVOCATION_TOKEN", type: "inherit" });
    expect(out[3]).toEqual(BINDINGS[3]);
  });

  it("refuses a Worker with no ALERT_PROBE_URLS", () => {
    expect(() => patchedBindings([BINDINGS[0]], "x")).toThrow(/ALERT_PROBE_URLS/);
  });

  it("read-back fails on a missing binding or the wrong value", () => {
    expect(readBackProblem(BINDINGS, BINDINGS, COMMITTED)).toBeNull();
    expect(
      readBackProblem(
        BINDINGS,
        BINDINGS.filter((b) => b.type !== "secret_text"),
        COMMITTED,
      ),
    ).toMatch(/JOB_INVOCATION_TOKEN/);
    expect(readBackProblem(BINDINGS, BINDINGS, "other")).toMatch(/expected other/);
  });
});

describe("verify-alerting Cloudflare calls (#437 R17, R18)", () => {
  const target = stagingTarget(TOML, "staging");

  it("R17: KV put goes to the namespace's value URL, token on stdin only", async () => {
    const { deps, calls } = fakeDeps([ok(null)]);
    await kvPut(deps, CREDS, target.namespaceId, "error-events:last-at", "2026-12-28T00:00:00Z");
    expect(calls).toHaveLength(1);
    expect(calls[0].args).toContain(
      "https://api.cloudflare.com/client/v4/accounts/acct/storage/kv/namespaces/20aab8dee7f342809679d36f1d96fc6c/values/error-events%3Alast-at",
    );
    expect(calls[0].args).toContain("PUT");
    expect(calls[0].args.join(" ")).not.toContain("tok-secret");
    expect(calls[0].stdin).toContain("Bearer tok-secret");
  });

  it("R17: a Cloudflare refusal throws, so no rows are inserted", async () => {
    const { deps } = fakeDeps([
      { success: false, errors: [{ code: 10000, message: "Authentication error" }] },
    ]);
    await expect(kvPut(deps, CREDS, target.namespaceId, "k", "v")).rejects.toThrow(
      /Authentication error/,
    );
  });

  it("R18: site-down reads, PATCHes and reads back", async () => {
    const down = siteDownUrls(COMMITTED);
    const after = patchedBindings(BINDINGS, down).map((b) =>
      b.type === "inherit" ? { name: b.name, type: "secret_text" } : b,
    );
    const { deps, calls } = fakeDeps([ok({ bindings: BINDINGS }), ok({}), ok({ bindings: after })]);
    let written = "";
    const result = await siteRehearsal(deps, CREDS, target, "site-down", (json) => {
      written = json;
      return noFile();
    });
    expect(result).toBe(down);
    expect(calls[1].args).toContain("PATCH");
    expect(calls[1].args.at(-1)).toBe(
      "https://api.cloudflare.com/client/v4/accounts/acct/workers/scripts/aheed-scheduler-staging/settings",
    );
    expect(JSON.parse(written).bindings).toEqual(patchedBindings(BINDINGS, down));
  });

  it("R18: site-down refuses when the deployed value is not the committed one, and PATCHes nothing", async () => {
    const changed = patchedBindings(BINDINGS, "https://elsewhere.example/api/health/live");
    const { deps, calls } = fakeDeps([ok({ bindings: changed })]);
    await expect(siteRehearsal(deps, CREDS, target, "site-down", noFile)).rejects.toThrow(
      /not the committed value/,
    );
    expect(calls).toHaveLength(1);
  });

  it("R18: a binding lost by the PATCH fails the run", async () => {
    const { deps } = fakeDeps([
      ok({ bindings: BINDINGS }),
      ok({}),
      ok({ bindings: BINDINGS.filter((b) => b.type !== "secret_text") }),
    ]);
    await expect(siteRehearsal(deps, CREDS, target, "site-restore", noFile)).rejects.toThrow(
      /JOB_INVOCATION_TOKEN/,
    );
  });
});
