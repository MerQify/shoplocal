/**
 * The staging regression suite (#440): five critical journeys, in Chromium, against the three
 * staging hosts in `e2e/hosts.ts`. There is no `webServer`, because the suite tests deployed
 * staging and never a local build. Run with `npm run e2e`, with the variables listed in
 * `docs/developer-portal/sdd/operator-runbook.md` ("Staging regression suite (#440)").
 *
 * Each host has a setup project (product pick, sign-ins) and a journey project that depends on it.
 * Hosts run in parallel, one worker each. Journeys within a host run serially.
 */
import { defineConfig, devices } from "@playwright/test";
import { CROSS_VENDOR_HOST, STAGING_HOSTS, assertStagingHost } from "./e2e/hosts";

const CI = Boolean(process.env.CI);

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: STAGING_HOSTS.length,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report", open: "never" }],
    ...(CI ? ([["github"]] as const) : []),
  ],
  use: {
    ...devices["Desktop Chrome"],
    // GitHub's runners are in the US. A UK locale keeps pages that read the browser's language
    // (Stripe's included) close to what a UK shopper sees. Stripe still picks its layout by IP,
    // which `e2e/support/stripe-checkout.ts` handles.
    locale: "en-GB",
    timezoneId: "Europe/London",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: STAGING_HOSTS.flatMap((h) => {
    const baseURL = `https://${assertStagingHost(h.host).host}`;
    return [
      {
        name: `setup-${h.name}`,
        testMatch: /setup[\\/]host\.setup\.ts$/,
        use: { ...devices["Desktop Chrome"], baseURL },
      },
      {
        name: h.name,
        testMatch:
          h.host === CROSS_VENDOR_HOST
            ? /journeys[\\/](critical-journeys|cross-vendor)\.spec\.ts$/
            : /journeys[\\/]critical-journeys\.spec\.ts$/,
        dependencies: [`setup-${h.name}`],
        use: { ...devices["Desktop Chrome"], baseURL },
      },
    ];
  }),
});
