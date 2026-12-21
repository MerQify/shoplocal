import { DealCard } from "@/components/promotions/DealCard";
import type { DealCard as DealCardData } from "@/lib/promotion-widget";

/**
 * #1896 R25 — "All deals" on the Shop page: every other live deal this visitor can use, with no store
 * limit. Ending Soon deals past the limit come first (soonest first, with their badges), then the
 * carousel's deals. The home carousel's "More Deals" card links here (`/categories#all-deals`).
 */
export function AllDealsSection({ deals }: { deals: DealCardData[] }) {
  if (deals.length === 0) return null;
  return (
    <section
      id="all-deals"
      data-all-deals
      className="scroll-mt-24 space-y-4 rounded-2xl border border-black/10 bg-white p-5 shadow-sm"
    >
      <h2 className="text-xl font-bold text-primary">All deals</h2>
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {deals.map((deal) => (
          <li key={deal.id}>
            <DealCard deal={deal} />
          </li>
        ))}
      </ul>
    </section>
  );
}
