/**
 * Picks the product the journeys buy on one host (#440, R9).
 *
 * Preference: a product that needs no stock tracking (`UNTRACKED` or `INFINITE`), so a run never
 * moves stock at all. Failing that, a `TRACKED` product with at least 5 in stock, whose stock
 * `scripts/e2e-cleanup.ts` puts back. On 28 Dec 2026 no staging vendor had an untracked product,
 * so the tracked fallback is the normal path today.
 *
 * The quantity is the smallest that reaches the vendor's minimum order for the host's fulfilment
 * method. Delivery uses the vendor minimum or any delivery-area override, whichever is higher, so
 * the order can't be refused by an area rule this list doesn't model.
 *
 * `chooseRunProducts` is pure, for the unit test. `loadRunProductCandidates` is the database read
 * the setup step makes, read-only.
 */
import type { Fulfilment } from "../hosts";

export const MIN_TRACKED_STOCK = 5;

export interface ProductCandidate {
  slug: string;
  name: string;
  basePricePence: number;
  stockMode: "UNTRACKED" | "INFINITE" | "TRACKED" | "UNKNOWN";
  quantity: number;
}

export interface RunProduct {
  slug: string;
  name: string;
  quantity: number;
  tracked: boolean;
}

export function runQuantity(basePricePence: number, minimumPence: number): number {
  if (minimumPence <= 0) return 1;
  return Math.max(1, Math.ceil(minimumPence / basePricePence));
}

/** Usable candidates, best first. Empty when none can be bought at the needed quantity. */
export function chooseRunProducts(
  candidates: ProductCandidate[],
  minimumPence: number,
): RunProduct[] {
  const usable: (RunProduct & { untracked: boolean })[] = [];
  for (const c of candidates) {
    if (c.basePricePence <= 0) continue;
    const quantity = runQuantity(c.basePricePence, minimumPence);
    const untracked = c.stockMode === "UNTRACKED" || c.stockMode === "INFINITE";
    const tracked = c.stockMode === "TRACKED";
    if (!untracked && !tracked) continue;
    // Two orders per run (journeys 2 and 3), so tracked stock must cover both.
    if (tracked && (c.quantity < MIN_TRACKED_STOCK || c.quantity < quantity * 2)) continue;
    usable.push({ slug: c.slug, name: c.name, quantity, tracked, untracked });
  }
  usable.sort(
    (a, b) =>
      Number(b.untracked) - Number(a.untracked) ||
      a.quantity - b.quantity ||
      a.slug.localeCompare(b.slug),
  );
  return usable.map(({ untracked: _untracked, ...p }) => p);
}

/** Minimal read surface, so the loader can take the bare client or a fake. */
export interface RunProductPrisma {
  vendor: {
    findUniqueOrThrow(args: unknown): Promise<{
      id: string;
      config: { minimumOrderPence: number; collectionMinimumOrderPence: number } | null;
      deliveryAreas: { minimumOrderPence: number | null }[];
    }>;
  };
  product: {
    findMany(args: unknown): Promise<
      {
        slug: string;
        name: string;
        basePrice: number;
        inventory: { stockMode: ProductCandidate["stockMode"]; quantity: number } | null;
      }[]
    >;
  };
}

export function minimumFor(
  fulfilment: Fulfilment,
  vendor: Awaited<ReturnType<RunProductPrisma["vendor"]["findUniqueOrThrow"]>>,
): number {
  if (fulfilment.method === "COLLECTION") return vendor.config?.collectionMinimumOrderPence ?? 0;
  const areaMinimums = vendor.deliveryAreas.map((a) => a.minimumOrderPence ?? 0);
  return Math.max(vendor.config?.minimumOrderPence ?? 0, ...areaMinimums);
}

export async function loadRunProductCandidates(
  prisma: RunProductPrisma,
  vendorSlug: string,
  fulfilment: Fulfilment,
): Promise<RunProduct[]> {
  const vendor = await prisma.vendor.findUniqueOrThrow({
    where: { slug: vendorSlug },
    select: {
      id: true,
      config: { select: { minimumOrderPence: true, collectionMinimumOrderPence: true } },
      deliveryAreas: { select: { minimumOrderPence: true } },
    },
  });
  const rows = await prisma.product.findMany({
    where: {
      vendorId: vendor.id,
      isActive: true,
      basePrice: { gt: 0 },
      category: { isActive: true },
      OR: [
        { inventory: { stockMode: { in: ["UNTRACKED", "INFINITE"] } } },
        { inventory: { stockMode: "TRACKED", quantity: { gte: MIN_TRACKED_STOCK } } },
      ],
    },
    select: {
      slug: true,
      name: true,
      basePrice: true,
      inventory: { select: { stockMode: true, quantity: true } },
    },
    take: 200,
  });
  return chooseRunProducts(
    rows.map((r) => ({
      slug: r.slug,
      name: r.name,
      basePricePence: r.basePrice,
      stockMode: r.inventory?.stockMode ?? "UNKNOWN",
      quantity: r.inventory?.quantity ?? 0,
    })),
    minimumFor(fulfilment, vendor),
  );
}
