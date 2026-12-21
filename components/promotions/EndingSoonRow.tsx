import { HorizontalScroller } from "@/components/layout/HorizontalScroller";
import { DealCard } from "@/components/promotions/DealCard";
import type { WidgetPromotion } from "@/lib/promotion-widget";

/**
 * #1896 R14 — the Shop page's Ending Soon row: the same deals, in the same order, as the Ending Soon
 * panel for this visitor (one read, `getAllDealsForVisitor`). Renders nothing when there are none.
 */
export function EndingSoonRow({ deals }: { deals: WidgetPromotion[] }) {
  if (deals.length === 0) return null;
  return (
    <section
      data-ending-soon
      className="space-y-4 rounded-2xl border border-black/10 bg-white p-5 shadow-sm"
    >
      <h2 className="text-xl font-bold text-primary">Ending Soon</h2>
      <HorizontalScroller
        itemLabel="ending soon deals"
        itemWidthClassName="[&>*]:w-64 [&>*]:shrink-0 sm:[&>*]:w-72"
      >
        {deals.map((deal) => (
          <DealCard key={deal.id} deal={deal} />
        ))}
      </HorizontalScroller>
    </section>
  );
}
