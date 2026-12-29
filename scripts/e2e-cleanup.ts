/**
 * Deletes every order the staging regression suite placed (#440, R7), and nothing else.
 *
 *   npx tsx scripts/e2e-cleanup.ts --db-env DIRECT_URL
 *   npx tsx scripts/e2e-cleanup.ts --db-env AFC_DIRECT_URL
 *
 * An e2e order is one whose `guestEmail` matches `^e2e-[^@]*@example\.com$`, or whose user is an
 * account in `scripts/lib/e2e-roster.ts` (`isE2eOrder`). The database query narrows by prefix,
 * suffix and roster, and the exact test is re-applied to each row before anything is deleted. So a
 * wider query can never widen the delete.
 *
 * One interactive transaction:
 * - Stock is put back for each `TRACKED` line of an order that isn't `CANCELLED`. A cancelled
 *   order's stock was already restored by the app's own cancel paths (`lib/repositories/orders.ts`).
 *   Restoring it again would inflate staging stock.
 * - The orders are deleted. Items, payment, status events, loyalty entries, discount use,
 *   refusals, reconciliation and recovery all cascade (`prisma/schema.prisma`).
 * - Each deleted order's `Address` row is deleted when it belongs to no user and no other order
 *   still uses it.
 *
 * Stripe test-mode payments stay in Stripe. The guard (`scripts/lib/e2e-db-guard.ts`) runs before
 * Prisma is loaded, exactly as in `scripts/e2e-accounts.ts`.
 */
import { pathToFileURL } from "node:url";
import { resolveGuardedDatabase } from "./lib/e2e-db-guard";
import { E2E_EMAILS, isE2eOrder } from "./lib/e2e-roster";

export interface CandidateOrder {
  id: string;
  status: string;
  guestEmail: string | null;
  addressId: string;
  user: { email: string } | null;
  items: { productId: string; quantity: number }[];
}

/** The transaction surface the cleanup needs. Lets a test pass a fake. */
export interface CleanupTx {
  order: {
    findMany(args: unknown): Promise<CandidateOrder[]>;
    deleteMany(args: { where: { id: { in: string[] } } }): Promise<{ count: number }>;
  };
  inventory: {
    updateMany(args: {
      where: { productId: string; stockMode: "TRACKED" };
      data: { quantity: { increment: number } };
    }): Promise<{ count: number }>;
  };
  address: {
    deleteMany(args: {
      where: { id: { in: string[] }; userId: null; orders: { none: Record<string, never> } };
    }): Promise<{ count: number }>;
  };
}

export interface CleanupResult {
  orders: number;
  stockLines: number;
  addresses: number;
}

/** The query that narrows candidates. `isE2eOrder` then decides each row exactly. */
export const CANDIDATE_QUERY = {
  where: {
    OR: [
      { guestEmail: { startsWith: "e2e-", endsWith: "@example.com" } },
      { user: { email: { in: E2E_EMAILS } } },
    ],
  },
  select: {
    id: true,
    status: true,
    guestEmail: true,
    addressId: true,
    user: { select: { email: true } },
    items: { select: { productId: true, quantity: true } },
  },
};

export async function cleanupE2eOrders(tx: CleanupTx): Promise<CleanupResult> {
  const candidates = await tx.order.findMany(CANDIDATE_QUERY);
  const orders = candidates.filter((o) =>
    isE2eOrder({ guestEmail: o.guestEmail, userEmail: o.user?.email ?? null }),
  );
  if (orders.length === 0) return { orders: 0, stockLines: 0, addresses: 0 };

  let stockLines = 0;
  for (const order of orders) {
    if (order.status === "CANCELLED") continue;
    for (const item of order.items) {
      const { count } = await tx.inventory.updateMany({
        where: { productId: item.productId, stockMode: "TRACKED" },
        data: { quantity: { increment: item.quantity } },
      });
      stockLines += count;
    }
  }

  const { count: deleted } = await tx.order.deleteMany({
    where: { id: { in: orders.map((o) => o.id) } },
  });
  const { count: addresses } = await tx.address.deleteMany({
    where: {
      id: { in: [...new Set(orders.map((o) => o.addressId))] },
      userId: null,
      orders: { none: {} },
    },
  });
  return { orders: deleted, stockLines, addresses };
}

async function main(): Promise<void> {
  const { dbEnv, url, host } = resolveGuardedDatabase(process.argv, process.env, process.cwd());
  const [{ PrismaClient }, { PrismaNeon }] = await Promise.all([
    import("@prisma/client"),
    import("@prisma/adapter-neon"),
  ]);
  const prisma = new PrismaClient({ adapter: new PrismaNeon({ connectionString: url }) });
  try {
    const result = await prisma.$transaction((tx) => cleanupE2eOrders(tx as unknown as CleanupTx), {
      timeout: 30_000,
    });
    console.log(
      `e2e-cleanup ${dbEnv} (${host}): ${result.orders} order(s), ${result.stockLines} stock line(s) restored, ${result.addresses} address(es)`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
