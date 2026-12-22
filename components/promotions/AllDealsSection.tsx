import { DealCard } from "@/components/promotions/DealCard";
import { ProductGrid } from "@/components/product/ProductGrid";
import type { DealCard as DealCardData } from "@/lib/promotion-widget";
import type { ProductGridDensity } from "@/lib/product-grid-density";

/**
 * #1896 R25 — "All deals" on the Shop page: every other live deal this visitor can use, with no store
 * limit. Ending Soon deals past the limit come first (soonest first, with their badges), then the
 * carousel's deals. The home carousel's "More Deals" card links here (`/categories#all-deals`).
 */
export function AllDealsSection({
  deals,
  density,
}: {
  deals: DealCardData[];
  /** #1904 R5 — the store's product grid columns, so deals sit in the same grid as products. */
  density: ProductGridDensity;
}) {
  if (deals.length === 0) return null;
  return (
    <section
      id="all-deals"
      data-all-deals
      className="scroll-mt-24 space-y-4 rounded-2xl border border-black/10 bg-white p-5 shadow-sm"
    >
      <h2 className="text-xl font-bold text-primary">All deals</h2>
      <ProductGrid as="ul" density={density}>
        {deals.map((deal) => (
          <DealCard key={deal.id} deal={deal} as="li" />
        ))}
      </ProductGrid>
    </section>
  );
}
