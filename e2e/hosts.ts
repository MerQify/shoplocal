/**
 * The staging regression suite's targets (#440): the ONLY hosts it may drive.
 *
 * Data only, no imports, so `playwright.config.ts`, the setup step and the Node scripts under
 * `scripts/` can all read it. A host missing here is a host the suite refuses
 * (`assertStagingHost`). Above all that includes every production host, so a mistyped base URL
 * can never place a real order.
 *
 * Fulfilment data was read from the staging databases on 28 Dec 2026:
 * - Aheed (both cells) offers Click & Collect with no collection minimum, and its slots are
 *   seeded. Collection keeps the journey clear of the £15 delivery minimum, which the only
 *   buyable shared-cell product (89p) could not reach.
 * - SriMart offers delivery only, to the RG area, with a £10 minimum. `RG1 2LU` answered
 *   `DELIVERABLE` from `/api/address/lookup` on srimart-staging.
 */

/** Which GitHub `staging` environment secret holds the host's database URL. */
export type DbEnv = "DIRECT_URL" | "AFC_DIRECT_URL";

export type Fulfilment =
  { method: "COLLECTION" } | { method: "DELIVERY"; street: string; town: string; postcode: string };

export interface StagingHost {
  /** Short project name used in Playwright's output and the state folder. */
  name: string;
  host: string;
  vendorSlug: string;
  dbEnv: DbEnv;
  /** The shared cell has two vendors on one database, so it can test cross-vendor refusal. */
  sharedCell: boolean;
  fulfilment: Fulfilment;
}

export const STAGING_HOSTS: readonly StagingHost[] = [
  {
    name: "aheed",
    host: "aheed-staging.merqify.com",
    vendorSlug: "aheed-food-centre",
    dbEnv: "DIRECT_URL",
    sharedCell: true,
    fulfilment: { method: "COLLECTION" },
  },
  {
    name: "srimart",
    host: "srimart-staging.merqify.com",
    vendorSlug: "srimart",
    dbEnv: "DIRECT_URL",
    sharedCell: true,
    fulfilment: {
      method: "DELIVERY",
      street: "1 Bridge Street",
      town: "Reading",
      postcode: "RG1 2LU",
    },
  },
  {
    name: "afc",
    host: "staging.aheedfoodcentre.co.uk",
    vendorSlug: "aheed-food-centre",
    dbEnv: "AFC_DIRECT_URL",
    sharedCell: false,
    fulfilment: { method: "COLLECTION" },
  },
];

/** The SriMart host, where the Aheed staff account is shown the refusal (R14). */
export const CROSS_VENDOR_HOST = "srimart-staging.merqify.com";
/** Whose staff account is refused there. */
export const CROSS_VENDOR_STAFF_SLUG = "aheed-food-centre";

/** Throws for any host the suite may not drive. Returns the entry otherwise. */
export function assertStagingHost(host: string): StagingHost {
  const entry = STAGING_HOSTS.find((h) => h.host === host.trim().toLowerCase());
  if (!entry) {
    throw new Error(
      `${host} is not a staging host the e2e suite may drive. Allowed: ${STAGING_HOSTS.map((h) => h.host).join(", ")}`,
    );
  }
  return entry;
}

/** The distinct vendor slugs a database holds, from this list. */
export function vendorSlugsFor(dbEnv: DbEnv): string[] {
  return [...new Set(STAGING_HOSTS.filter((h) => h.dbEnv === dbEnv).map((h) => h.vendorSlug))];
}
