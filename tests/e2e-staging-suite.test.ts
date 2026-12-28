/**
 * #440 — the staging regression suite's own safety rails, tested without a browser or a database:
 * the host list (R3), the roster (R5), the accounts script (R6), the cleanup selection (R7), the
 * database guard (R8) and the run-product choice (R9).
 */
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STAGING_HOSTS, assertStagingHost, vendorSlugsFor } from "@/e2e/hosts";
import { chooseRunProducts, minimumFor, runQuantity } from "@/e2e/support/run-product";
import { DEMO_EMAILS } from "@/scripts/lib/demo-roster";
import {
  E2E_ACCOUNTS,
  E2E_EMAIL_PATTERN,
  e2eAccountsFor,
  isE2eOrder,
} from "@/scripts/lib/e2e-roster";
import { checkE2eDatabase, dbEnvArg, productionHostsUnder } from "@/scripts/lib/e2e-db-guard";
import { addDemoAccounts, type DemoPrisma } from "@/scripts/demo-accounts";
import { e2ePassword } from "@/scripts/e2e-accounts";
import { cleanupE2eOrders, type CandidateOrder, type CleanupTx } from "@/scripts/e2e-cleanup";

describe("R3 — host list", () => {
  it("accepts exactly the three staging hosts", () => {
    expect(STAGING_HOSTS.map((h) => h.host)).toEqual([
      "aheed-staging.merqify.com",
      "srimart-staging.merqify.com",
      "staging.aheedfoodcentre.co.uk",
    ]);
    for (const h of STAGING_HOSTS) expect(assertStagingHost(h.host)).toBe(h);
  });

  it.each([
    "aheed.merqify.com",
    "srimart.merqify.com",
    "aheedfoodcentre.co.uk",
    "www.aheedfoodcentre.co.uk",
    "localhost:3000",
  ])("refuses %s", (host) => {
    expect(() => assertStagingHost(host)).toThrow(/not a staging host/);
  });

  it("maps each database to the vendors it holds", () => {
    expect(vendorSlugsFor("DIRECT_URL")).toEqual(["aheed-food-centre", "srimart"]);
    expect(vendorSlugsFor("AFC_DIRECT_URL")).toEqual(["aheed-food-centre"]);
  });
});

describe("R5 — roster", () => {
  it("uses only e2e-…@example.com addresses", () => {
    for (const a of E2E_ACCOUNTS) expect(a.email).toMatch(E2E_EMAIL_PATTERN);
  });

  it("shares no address with the demo roster", () => {
    for (const a of E2E_ACCOUNTS) expect(DEMO_EMAILS).not.toContain(a.email);
  });

  it("grants no ADMIN role at platform or vendor level", () => {
    for (const a of E2E_ACCOUNTS) {
      expect(a.platformRole).toBe("CUSTOMER");
      expect(a.vendorRole === undefined || a.vendorRole === "STAFF").toBe(true);
    }
  });

  it("gives each database the customer plus staff for its own vendors", () => {
    expect(e2eAccountsFor("DIRECT_URL").map((a) => a.email)).toEqual([
      "e2e-customer@example.com",
      "e2e-staff-aheed-food-centre@example.com",
      "e2e-staff-srimart@example.com",
    ]);
    expect(e2eAccountsFor("AFC_DIRECT_URL").map((a) => a.email)).toEqual([
      "e2e-customer@example.com",
      "e2e-staff-aheed-food-centre@example.com",
    ]);
  });
});

describe("R6 — accounts script", () => {
  it("refuses an empty or short password", () => {
    expect(() => e2ePassword({})).toThrow(/E2E_ACCOUNT_PASSWORD/);
    expect(() => e2ePassword({ E2E_ACCOUNT_PASSWORD: "short" })).toThrow(/E2E_ACCOUNT_PASSWORD/);
    expect(e2ePassword({ E2E_ACCOUNT_PASSWORD: "long-enough" })).toBe("long-enough");
  });

  it("writes only e2e addresses, with no legacy lookup, and reconciles STAFF memberships", async () => {
    const touched: string[] = [];
    const signedUp: string[] = [];
    const memberships: { userId: string; vendorId: string; role: string }[] = [];
    const prisma: DemoPrisma = {
      user: {
        async findUnique({ where }) {
          touched.push(where.email);
          return null;
        },
        async update({ where }) {
          touched.push(where.email);
          return { id: `id-${where.email}` };
        },
        async deleteMany() {
          throw new Error("must not delete");
        },
      },
      vendor: {
        async findFirstOrThrow() {
          return { id: "vendor-default" };
        },
        async findUniqueOrThrow({ where }) {
          return { id: `vendor-${where.slug}` };
        },
      },
      vendorMembership: {
        async upsert({ create }) {
          memberships.push(create);
          return create;
        },
      },
    };
    await addDemoAccounts(
      prisma,
      async (account) => {
        signedUp.push(account.email);
      },
      "long-enough",
      e2eAccountsFor("DIRECT_URL"),
      null,
    );
    expect(touched.length).toBeGreaterThan(0);
    for (const email of [...touched, ...signedUp]) {
      expect(email).toMatch(E2E_EMAIL_PATTERN);
      expect(DEMO_EMAILS).not.toContain(email);
    }
    expect(signedUp).toEqual(e2eAccountsFor("DIRECT_URL").map((a) => a.email));
    expect(memberships).toEqual([
      {
        userId: "id-e2e-staff-aheed-food-centre@example.com",
        vendorId: "vendor-aheed-food-centre",
        role: "STAFF",
      },
      { userId: "id-e2e-staff-srimart@example.com", vendorId: "vendor-srimart", role: "STAFF" },
    ]);
  });
});

describe("R7 — cleanup", () => {
  function fakeTx(orders: CandidateOrder[]) {
    const stock: { productId: string; increment: number }[] = [];
    const deletedOrders: string[] = [];
    const deletedAddresses: string[] = [];
    const tx: CleanupTx = {
      order: {
        async findMany() {
          return orders;
        },
        async deleteMany({ where }) {
          deletedOrders.push(...where.id.in);
          return { count: where.id.in.length };
        },
      },
      inventory: {
        async updateMany({ where, data }) {
          stock.push({ productId: where.productId, increment: data.quantity.increment });
          return { count: 1 };
        },
      },
      address: {
        async deleteMany({ where }) {
          deletedAddresses.push(...where.id.in);
          return { count: where.id.in.length };
        },
      },
    };
    return { tx, stock, deletedOrders, deletedAddresses };
  }

  const order = (over: Partial<CandidateOrder>): CandidateOrder => ({
    id: "o",
    status: "CONFIRMED",
    guestEmail: null,
    addressId: "a",
    user: null,
    items: [{ productId: "p1", quantity: 2 }],
    ...over,
  });

  it("decides e2e orders exactly, by guest email or roster user", () => {
    expect(isE2eOrder({ guestEmail: "e2e-guest-1@example.com", userEmail: null })).toBe(true);
    expect(isE2eOrder({ guestEmail: null, userEmail: "e2e-customer@example.com" })).toBe(true);
    expect(isE2eOrder({ guestEmail: "shopper@example.com", userEmail: null })).toBe(false);
    expect(isE2eOrder({ guestEmail: "e2e-guest@example.com.evil", userEmail: null })).toBe(false);
    expect(isE2eOrder({ guestEmail: "e2e-x@other.com", userEmail: null })).toBe(false);
    expect(isE2eOrder({ guestEmail: null, userEmail: "e2e-someone@example.com" })).toBe(false);
    expect(isE2eOrder({ guestEmail: null, userEmail: "demo-customer@merqify.com" })).toBe(false);
  });

  it("deletes only e2e orders, even if the query returned a wider set", async () => {
    const { tx, deletedOrders, deletedAddresses } = fakeTx([
      order({ id: "guest", guestEmail: "e2e-guest-run1@example.com", addressId: "a1" }),
      order({ id: "customer", user: { email: "e2e-customer@example.com" }, addressId: "a2" }),
      order({ id: "real", guestEmail: "e2e-lookalike@gmail.com", addressId: "a3" }),
      order({ id: "demo", user: { email: "demo-customer@merqify.com" }, addressId: "a4" }),
    ]);
    const result = await cleanupE2eOrders(tx);
    expect(deletedOrders).toEqual(["guest", "customer"]);
    expect(deletedAddresses).toEqual(["a1", "a2"]);
    expect(result.orders).toBe(2);
  });

  it("puts tracked stock back by the line quantity, except for cancelled orders", async () => {
    const { tx, stock } = fakeTx([
      order({
        id: "paid",
        guestEmail: "e2e-guest-1@example.com",
        items: [{ productId: "p1", quantity: 2 }],
      }),
      order({
        id: "cancelled",
        status: "CANCELLED",
        guestEmail: "e2e-guest-2@example.com",
        items: [{ productId: "p2", quantity: 5 }],
      }),
    ]);
    const result = await cleanupE2eOrders(tx);
    expect(stock).toEqual([{ productId: "p1", increment: 2 }]);
    expect(result.stockLines).toBe(1);
  });

  it("does nothing when there is nothing to clean", async () => {
    const { tx, deletedOrders } = fakeTx([order({ guestEmail: "real@example.org" })]);
    expect(await cleanupE2eOrders(tx)).toEqual({ orders: 0, stockLines: 0, addresses: 0 });
    expect(deletedOrders).toEqual([]);
  });
});

describe("R8 — database guard", () => {
  const STAGING = "postgresql://u:p@ep-staging-1.eu-west-2.aws.neon.tech/db";
  const STAGING_POOLED = "postgresql://u:p@ep-staging-1-pooler.eu-west-2.aws.neon.tech/db";

  it("refuses a host that isn't listed", () => {
    expect(checkE2eDatabase(STAGING, "ep-other.eu-west-2.aws.neon.tech", new Set())).toEqual({
      ok: false,
      reason: "ep-staging-1.eu-west-2.aws.neon.tech is not in E2E_DB_HOSTS",
    });
  });

  it("refuses when E2E_DB_HOSTS is empty", () => {
    expect(checkE2eDatabase(STAGING, "", new Set()).ok).toBe(false);
    expect(checkE2eDatabase(STAGING, undefined, new Set()).ok).toBe(false);
  });

  it("refuses a production host even when listed", () => {
    const result = checkE2eDatabase(
      STAGING,
      "ep-staging-1.eu-west-2.aws.neon.tech",
      new Set(["ep-staging-1.eu-west-2.aws.neon.tech"]),
    );
    expect(result).toEqual({
      ok: false,
      reason: "ep-staging-1.eu-west-2.aws.neon.tech is a production database host",
    });
  });

  it("refuses an empty URL", () => {
    expect(checkE2eDatabase(undefined, "ep-staging-1.eu-west-2.aws.neon.tech", new Set()).ok).toBe(
      false,
    );
  });

  it("allows a listed host in either its pooled or direct form", () => {
    for (const listed of [
      "ep-staging-1.eu-west-2.aws.neon.tech",
      "ep-staging-1-pooler.eu-west-2.aws.neon.tech",
    ]) {
      for (const url of [STAGING, STAGING_POOLED]) {
        expect(checkE2eDatabase(url, ` other.host , ${listed}`, new Set())).toEqual({
          ok: true,
          host: "ep-staging-1.eu-west-2.aws.neon.tech",
        });
      }
    }
  });

  it("reads production hosts from the production vars files that exist", () => {
    const root = mkdtempSync(join(tmpdir(), "e2e-guard-"));
    mkdirSync(join(root, "secrets"));
    writeFileSync(
      join(root, "secrets", "merqify-production.vars"),
      'DIRECT_URL="postgresql://u:p@ep-prod-9.eu-west-2.aws.neon.tech/db"\n',
    );
    expect(productionHostsUnder(root)).toEqual(new Set(["ep-prod-9.eu-west-2.aws.neon.tech"]));
    expect(productionHostsUnder(join(root, "missing"))).toEqual(new Set());
  });

  it("takes --db-env as one of the two variable names only", () => {
    expect(dbEnvArg(["--db-env", "DIRECT_URL"])).toBe("DIRECT_URL");
    expect(dbEnvArg(["--db-env", "AFC_DIRECT_URL"])).toBe("AFC_DIRECT_URL");
    expect(() => dbEnvArg(["--db-env", "DATABASE_URL"])).toThrow();
    expect(() => dbEnvArg([])).toThrow();
  });
});

describe("R9 — run product", () => {
  it("works out the smallest quantity that reaches the minimum", () => {
    expect(runQuantity(89, 0)).toBe(1);
    expect(runQuantity(2499, 1000)).toBe(1);
    expect(runQuantity(89, 1500)).toBe(17);
  });

  it("prefers untracked stock, then the smallest quantity, then the slug", () => {
    const chosen = chooseRunProducts(
      [
        { slug: "b-tracked", name: "B", basePricePence: 500, stockMode: "TRACKED", quantity: 20 },
        {
          slug: "c-untracked",
          name: "C",
          basePricePence: 100,
          stockMode: "UNTRACKED",
          quantity: 0,
        },
        { slug: "a-tracked", name: "A", basePricePence: 500, stockMode: "TRACKED", quantity: 20 },
        { slug: "low-stock", name: "L", basePricePence: 500, stockMode: "TRACKED", quantity: 4 },
        { slug: "unknown", name: "U", basePricePence: 500, stockMode: "UNKNOWN", quantity: 99 },
        { slug: "free", name: "F", basePricePence: 0, stockMode: "INFINITE", quantity: 0 },
      ],
      1000,
    );
    expect(chosen.map((p) => p.slug)).toEqual(["c-untracked", "a-tracked", "b-tracked"]);
    expect(chosen[0]).toEqual({ slug: "c-untracked", name: "C", quantity: 10, tracked: false });
  });

  it("drops a tracked product whose stock can't cover two orders at the run quantity", () => {
    const chosen = chooseRunProducts(
      [{ slug: "x", name: "X", basePricePence: 89, stockMode: "TRACKED", quantity: 20 }],
      1500,
    );
    expect(chosen).toEqual([]);
  });

  it("uses the collection minimum for collection, and the highest delivery minimum for delivery", () => {
    const vendor = {
      id: "v",
      config: { minimumOrderPence: 1500, collectionMinimumOrderPence: 0 },
      deliveryAreas: [{ minimumOrderPence: null }, { minimumOrderPence: 2000 }],
    };
    expect(minimumFor({ method: "COLLECTION" }, vendor)).toBe(0);
    expect(minimumFor({ method: "DELIVERY", street: "s", town: "t", postcode: "p" }, vendor)).toBe(
      2000,
    );
  });
});
