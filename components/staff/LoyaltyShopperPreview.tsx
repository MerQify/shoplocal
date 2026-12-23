import { LoyaltyRatesCard } from "@/components/rewards/LoyaltyRatesCard";
import { FestiveBonusDealCard } from "@/components/promotions/FestiveBonusDealCard";
import type { LoyaltyRatesData } from "@/lib/loyalty";
import type { FestiveBonusCard } from "@/lib/festive-bonus";
import { bonusDayRates } from "@/lib/loyalty-preview";

/**
 * #1913 R9 — `/staff/loyalty`'s read-only "What shoppers see": the shoppers' own rewards card, right
 * now and on a bonus day, and the Ending Soon bonus card, all from the saved settings. The same
 * components shoppers get, so the preview cannot drift from them.
 */
export function LoyaltyShopperPreview({
  rates,
  storeName,
  bonusCard,
}: {
  rates: LoyaltyRatesData;
  storeName: string;
  bonusCard: FestiveBonusCard | null;
}) {
  const bonusDay = bonusDayRates(rates);
  return (
    <section
      aria-labelledby="shopper-preview-heading"
      data-shopper-preview=""
      className="mb-8 space-y-4 rounded-2xl border border-black/10 bg-surface-muted p-5"
    >
      <div>
        <h2 id="shopper-preview-heading" className="text-lg font-semibold text-primary">
          What shoppers see
        </h2>
        <p className="text-sm text-primary-muted">
          Built from the settings saved below; it changes after each save. Shoppers see this card in
          the Rewards panel and on their account&apos;s Loyalty &amp; Rewards page.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div data-preview="now" className="space-y-2">
          <h3 className="text-sm font-semibold text-primary">Right now</h3>
          <LoyaltyRatesCard rates={rates} storeName={storeName} authenticated />
        </div>
        {bonusDay && (
          <div data-preview="bonus-day" className="space-y-2">
            <h3 className="text-sm font-semibold text-primary">During a bonus period</h3>
            <LoyaltyRatesCard rates={bonusDay} storeName={storeName} authenticated />
          </div>
        )}
      </div>
      {bonusCard && (
        <div data-preview="ending-soon" className="space-y-2">
          <h3 className="text-sm font-semibold text-primary">Ending Soon card</h3>
          <p className="text-xs text-primary-muted">
            Shown first in the home page&apos;s Ending Soon panel and the Shop page&apos;s Ending
            Soon row while the bonus period runs.
          </p>
          <div className="w-52">
            <FestiveBonusDealCard bonus={bonusCard} interactive={false} />
          </div>
        </div>
      )}
    </section>
  );
}
