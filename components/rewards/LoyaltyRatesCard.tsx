import { formatPrice } from "@/components/product/format-price";
import { Icon } from "@/components/icons/Icon";
import {
  activeBonusPeriod,
  formatBonusDay,
  formatPointsRate,
  loyaltyExamples,
  nextBonusPeriod,
  type LoyaltyRatesData,
} from "@/lib/loyalty";

/** Badge colours by position: Standard, then the first tier (silver), the second (gold), the rest. */
const TIER_BADGES = [
  "bg-surface-muted text-primary border border-black/10",
  "bg-urgency-yellow text-urgency-ink",
  "bg-action text-white",
];

/**
 * #1908 R7 — how this store's rewards work, built only from its own settings (owner: "values should
 * be configurable"): the standard rate, each tier's single-order threshold and rate, the point
 * value, whether a festive bonus period is on, and the worked examples. No emoji: tier markers are
 * coloured badges from the design tokens. The store name comes from the caller, never a literal.
 *
 * #1910 R10 — a store with tiers shows them, and the examples, only while a bonus period runs (owner,
 * 22 Dec): off-season the card shows the Standard rate, the point value and when the bonus rates
 * return. A store with no tiers always shows its Standard examples.
 */
export function LoyaltyRatesCard({
  rates,
  storeName,
  authenticated,
}: {
  rates: LoyaltyRatesData;
  storeName: string;
  authenticated: boolean;
}) {
  const tiers = [...rates.tiers].sort((a, b) => a.thresholdPence - b.thresholdPence);
  const active = activeBonusPeriod(rates.periods, rates.today);
  const next = active ? null : nextBonusPeriod(rates.periods, rates.today);
  const offSeason = tiers.length > 0 && !active;
  const examples = loyaltyExamples(rates.exampleAmountsPence, rates, tiers);
  const tierNames = tiers.map((t) => t.name);
  const tierList =
    tierNames.length <= 1
      ? (tierNames[0] ?? "")
      : `${tierNames.slice(0, -1).join(", ")} and ${tierNames[tierNames.length - 1]}`;

  return (
    <section
      data-loyalty-rates
      className="space-y-3 rounded-2xl border border-black/10 bg-white p-4"
    >
      <p className="text-sm font-semibold text-primary">
        {authenticated
          ? `Earn reward points every time you shop at ${storeName}.`
          : `Sign in and earn reward points every time you shop at ${storeName}.`}
      </p>

      <ul className="space-y-2 text-xs text-primary-muted">
        <li className="flex items-start gap-2">
          <span className="inline-block shrink-0 rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold uppercase text-white">
            Standard
          </span>
          <span>
            Earn {formatPointsRate(rates.pointsPerPoundEarned, 10000)}{" "}
            {rates.pointsPerPoundEarned === 1 ? "point" : "points"} per £1 spent.
          </span>
        </li>
        {!offSeason &&
          tiers.map((tier, i) => (
            <li key={tier.key} className="flex items-start gap-2">
              <span
                className={`inline-block shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${TIER_BADGES[Math.min(i, TIER_BADGES.length - 1)]}`}
              >
                {tier.name}
              </span>
              <span>
                Spend {formatPrice(tier.thresholdPence)} or more in a single order and earn{" "}
                {formatPointsRate(rates.pointsPerPoundEarned, tier.multiplierBps)} points per £1.
              </span>
            </li>
          ))}
      </ul>

      <p className="text-sm font-bold text-primary">
        100 points = {formatPrice(100 * rates.pencePerPointRedeemed)} off your next shop!
      </p>

      {tiers.length > 0 && (
        <p data-bonus-status className="flex items-start gap-1.5 text-xs font-semibold text-action">
          <Icon name="sparkles" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {active
              ? `${active.name} bonus on until ${formatBonusDay(active.endDay)}.`
              : `${tierList} bonus rates return during special occasions.${
                  next
                    ? ` Next: ${next.name}, ${formatBonusDay(next.startDay)} – ${formatBonusDay(next.endDay)}.`
                    : ""
                }`}
          </span>
        </p>
      )}

      {!offSeason && (
        <table className="w-full text-left text-xs text-primary-muted">
          <caption className="mb-1 text-left text-xs font-semibold text-primary">
            Examples of how it works
          </caption>
          <thead>
            <tr className="border-b border-black/10 text-primary">
              <th scope="col" className="py-1 pr-2 font-semibold">
                Order value
              </th>
              <th scope="col" className="py-1 pr-2 font-semibold">
                Reward rate
              </th>
              <th scope="col" className="py-1 pr-2 text-right font-semibold">
                Points earned
              </th>
              <th scope="col" className="py-1 text-right font-semibold">
                Value
              </th>
            </tr>
          </thead>
          <tbody>
            {examples.map((row) => (
              <tr key={row.amountPence} className="border-b border-black/5">
                <td className="py-1 pr-2">{formatPrice(row.amountPence)}</td>
                <td className="py-1 pr-2">{row.rateName}</td>
                <td className="py-1 pr-2 text-right">{row.points}</td>
                <td className="py-1 text-right">{formatPrice(row.valuePence)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
