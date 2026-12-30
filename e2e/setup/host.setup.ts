/**
 * Runs once per host before its journeys (#440, R9):
 * 1. picks the run product from the host's database (read-only), and checks its page in the browser
 * 2. makes the run id and guest email
 * 3. signs in as the e2e customer and the host vendor's e2e staff member, and saves both sessions
 *
 * Signing in here, once, keeps the suite inside the sign-in limit of 5 per IP per vendor per minute
 * (`lib/repositories/auth-rate-limit.ts`). The journeys reuse the saved sessions.
 *
 * The database read goes through the same allowlist as the scripts' writes
 * (`scripts/lib/e2e-db-guard.ts`), so the suite can't read a production database either.
 */
import { test as setup, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import { checkE2eDatabase, productionHostsUnder } from "../../scripts/lib/e2e-db-guard";
import { E2E_CUSTOMER_EMAIL, e2eStaffEmail } from "../../scripts/lib/e2e-roster";
import {
  loadRunProductCandidates,
  type RunProduct,
  type RunProductPrisma,
} from "../support/run-product";
import { saveSignedInState } from "../support/shop";
import { customerStatePath, hostFor, staffStatePath, writeRun } from "../support/state";

setup("prepare the host: run product, sessions", async ({ browser, page }, testInfo) => {
  const host = hostFor(testInfo);
  const password = process.env.E2E_ACCOUNT_PASSWORD ?? "";
  expect(
    password.length,
    "E2E_ACCOUNT_PASSWORD must be set (8+ characters)",
  ).toBeGreaterThanOrEqual(8);

  const url = process.env[host.dbEnv];
  const guard = checkE2eDatabase(
    url,
    process.env.E2E_DB_HOSTS,
    productionHostsUnder(process.cwd()),
  );
  if (!guard.ok) throw new Error(`${host.dbEnv} refused: ${guard.reason}`);

  const prisma = new PrismaClient({ adapter: new PrismaNeon({ connectionString: url! }) });
  let candidates: RunProduct[];
  try {
    candidates = await loadRunProductCandidates(
      prisma as unknown as RunProductPrisma,
      host.vendorSlug,
      host.fulfilment,
    );
  } finally {
    await prisma.$disconnect();
  }

  let product: RunProduct | undefined;
  for (const candidate of candidates.slice(0, 5)) {
    await page.goto(`/products/${candidate.slug}`);
    const add = page.getByRole("button", { name: "Add to cart", exact: true });
    if ((await add.count()) && (await add.isEnabled())) {
      product = candidate;
      break;
    }
  }
  if (!product) {
    throw new Error(
      `${host.vendorSlug} on ${host.host} has no product the suite can buy: none untracked, and none tracked with enough stock and an enabled Add to cart`,
    );
  }

  const runId = `${process.env.GITHUB_RUN_ID ?? "local"}-${Date.now().toString(36)}`;
  writeRun(host, { runId, guestEmail: `e2e-guest-${runId}@example.com`, product });

  const baseURL = `https://${host.host}`;
  await saveSignedInState(browser, baseURL, E2E_CUSTOMER_EMAIL, password, customerStatePath(host));
  await saveSignedInState(
    browser,
    baseURL,
    e2eStaffEmail(host.vendorSlug),
    password,
    staffStatePath(host),
  );
});
