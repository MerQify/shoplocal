"use client";

import { useActionState, useState } from "react";
import {
  addLoyaltyBonusPeriod,
  removeLoyaltyBonusPeriod,
  saveLoyaltyExampleAmounts,
} from "@/features/admin/loyalty-bonus";
import {
  BONUS_END_FIELD,
  BONUS_ID_FIELD,
  BONUS_NAME_FIELD,
  BONUS_NAME_MAX,
  BONUS_START_FIELD,
  EXAMPLE_AMOUNTS_FIELD,
  formatExampleAmounts,
  initialLoyaltySettingFormState,
} from "@/lib/loyalty-bonus-settings";
import { inputClass, labelClass } from "@/lib/form-classes";
import { Icon } from "@/components/icons/Icon";
import { BonusPeriodImageControls } from "@/components/staff/BonusPeriodImageControls";

interface Period {
  id: string;
  name: string;
  startDay: string;
  endDay: string;
  /** #1913 — the period's picture, composed from its key by the page, or null. */
  imageUrl: string | null;
  imageNeedsReview: boolean;
}

const dayLabel = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/**
 * #1908 R6 — `/staff/loyalty`'s festive bonus periods and the worked-examples amounts. Separate
 * forms and actions from the loyalty settings form, so each reports its own result. The amounts
 * input is controlled: React resets an uncontrolled form once its action completes, which would
 * wipe what the admin typed when the save is refused.
 */
export function LoyaltyBonusForm({
  periods,
  exampleAmountsPence,
}: {
  periods: Period[];
  exampleAmountsPence: number[];
}) {
  const [addState, addAction, adding] = useActionState(
    addLoyaltyBonusPeriod,
    initialLoyaltySettingFormState,
  );
  const [removeState, removeAction, removing] = useActionState(
    removeLoyaltyBonusPeriod,
    initialLoyaltySettingFormState,
  );
  const [amountsState, amountsAction, savingAmounts] = useActionState(
    saveLoyaltyExampleAmounts,
    initialLoyaltySettingFormState,
  );
  const [name, setName] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [amounts, setAmounts] = useState(formatExampleAmounts(exampleAmountsPence));

  const buttonClass =
    "min-h-tap rounded-xl bg-action px-4 py-2 text-sm font-semibold text-white hover:bg-action-hover disabled:opacity-60 lg:min-h-0";

  return (
    <>
      <section
        aria-labelledby="festive-bonus-heading"
        className="mt-8 space-y-4 rounded-2xl border border-black/10 bg-white p-5"
      >
        <h2 id="festive-bonus-heading" className="text-lg font-semibold text-primary">
          Bonus periods (special occasions)
        </h2>
        <p className="text-sm text-primary-muted">
          Orders placed on any day from the first to the last day of a period earn their
          order&apos;s tier rate (for example Silver on £50 or more). On every other day, every
          order earns the base rate. Days are UK calendar days. Each period can have a picture for
          its card in the Ending Soon panel and row: upload one, or generate one with AI.
        </p>

        {periods.length === 0 ? (
          <p className="text-sm text-primary-muted">No bonus periods set, so tier rates are off.</p>
        ) : (
          <ul className="space-y-2">
            {periods.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/10 bg-surface-muted px-4 py-2"
              >
                <span className="text-sm text-primary">
                  <strong>{p.name}</strong>: {dayLabel(p.startDay)} to {dayLabel(p.endDay)}
                </span>
                <form action={removeAction}>
                  <input type="hidden" name={BONUS_ID_FIELD} value={p.id} />
                  <button
                    type="submit"
                    disabled={removing}
                    aria-label={`Remove ${p.name}`}
                    className="inline-flex min-h-tap items-center gap-1 rounded-lg px-3 text-sm font-semibold text-danger hover:bg-white disabled:opacity-60 lg:min-h-0"
                  >
                    <Icon name="trash" className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </form>
                <BonusPeriodImageControls
                  periodId={p.id}
                  periodName={p.name}
                  imageUrl={p.imageUrl}
                  imageNeedsReview={p.imageNeedsReview}
                />
              </li>
            ))}
          </ul>
        )}
        {removeState.error && (
          <p role="alert" className="text-sm text-danger">
            {removeState.error}
          </p>
        )}

        <form
          action={addAction}
          className="grid gap-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end"
        >
          <div>
            <label className={labelClass} htmlFor={BONUS_NAME_FIELD}>
              Name
            </label>
            <input
              id={BONUS_NAME_FIELD}
              name={BONUS_NAME_FIELD}
              maxLength={BONUS_NAME_MAX}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor={BONUS_START_FIELD}>
              First day
            </label>
            <input
              id={BONUS_START_FIELD}
              name={BONUS_START_FIELD}
              type="date"
              value={start}
              onChange={(e) => setStart(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor={BONUS_END_FIELD}>
              Last day
            </label>
            <input
              id={BONUS_END_FIELD}
              name={BONUS_END_FIELD}
              type="date"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
              className={inputClass}
            />
          </div>
          <button type="submit" disabled={adding} className={buttonClass}>
            {adding ? "Adding…" : "Add period"}
          </button>
        </form>
        {addState.saved && (
          <p role="status" className="text-sm text-primary-muted">
            Added.
          </p>
        )}
        {addState.error && (
          <p role="alert" className="text-sm text-danger">
            {addState.error}
          </p>
        )}
      </section>

      <section
        aria-labelledby="example-amounts-heading"
        className="mt-8 space-y-3 rounded-2xl border border-black/10 bg-white p-5"
      >
        <h2 id="example-amounts-heading" className="text-lg font-semibold text-primary">
          Example order amounts
        </h2>
        <form action={amountsAction} className="space-y-3">
          <div>
            <label className={labelClass} htmlFor={EXAMPLE_AMOUNTS_FIELD}>
              Order values shown in the shoppers&apos; &quot;Examples of how it works&quot; table
              (£)
            </label>
            <p id={`${EXAMPLE_AMOUNTS_FIELD}-hint`} className="text-xs text-primary-muted">
              1 to 10 amounts from £1 to £1,000, separated by commas, for example 25, 49, 50, 75,
              100.
            </p>
            <input
              id={EXAMPLE_AMOUNTS_FIELD}
              name={EXAMPLE_AMOUNTS_FIELD}
              value={amounts}
              onChange={(e) => setAmounts(e.target.value)}
              aria-describedby={`${EXAMPLE_AMOUNTS_FIELD}-hint`}
              className={inputClass}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={savingAmounts} className={buttonClass}>
              {savingAmounts ? "Saving…" : "Save amounts"}
            </button>
            {amountsState.saved && (
              <p role="status" className="text-sm text-primary-muted">
                Saved.
              </p>
            )}
            {amountsState.error && (
              <p role="alert" className="text-sm text-danger">
                {amountsState.error}
              </p>
            )}
          </div>
        </form>
      </section>
    </>
  );
}
