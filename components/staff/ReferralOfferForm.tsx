"use client";

import { useActionState, useState } from "react";
import { saveReferralOffer } from "@/features/admin/referral-offer";
import {
  initialReferralOfferFormState,
  penceToPounds,
  REFERRAL_DISCOUNT_FIELD,
  REFERRAL_MIN_ORDER_FIELD,
  REFERRAL_BONUS_POINTS_FIELD,
} from "@/lib/referral-offer-settings";
import type { ReferralOffer } from "@/lib/referrals";

/**
 * #1902 R5 — the `/staff/loyalty` Referral offer section. Its own form and action, apart from the
 * loyalty settings form, so it reports its own result ("N referral code(s) updated").
 *
 * The inputs are CONTROLLED: React resets an uncontrolled form once its action completes, which
 * would wipe what the admin typed when the save is refused.
 */
export function ReferralOfferForm({ offer }: { offer: ReferralOffer }) {
  const [state, formAction, pending] = useActionState(
    saveReferralOffer,
    initialReferralOfferFormState,
  );
  const [discount, setDiscount] = useState(penceToPounds(offer.discountPence));
  const [minOrder, setMinOrder] = useState(penceToPounds(offer.minOrderPence));
  const [points, setPoints] = useState(String(offer.rewardPoints));

  const inputClass = "mt-1 w-32 rounded-lg border border-black/20 px-3 py-2";

  return (
    <section
      aria-labelledby="referral-offer-heading"
      className="mt-8 rounded-2xl border border-black/10 p-5"
    >
      <h2 id="referral-offer-heading" className="text-lg font-semibold text-primary">
        Referral offer
      </h2>
      <p className="mb-4 text-sm text-primary-muted">
        What a friend gets from a customer&apos;s referral link, and what the customer earns when
        that friend&apos;s order is paid. Saving also updates every referral code your customers
        already hold.
      </p>
      <form action={formAction} className="space-y-4">
        <div>
          <label htmlFor={REFERRAL_DISCOUNT_FIELD} className="block font-semibold text-primary">
            Friend&apos;s discount (£)
          </label>
          <p id={`${REFERRAL_DISCOUNT_FIELD}-hint`} className="text-sm text-primary-muted">
            £1-£20 off the friend&apos;s order.
          </p>
          <input
            id={REFERRAL_DISCOUNT_FIELD}
            name={REFERRAL_DISCOUNT_FIELD}
            inputMode="decimal"
            value={discount}
            onChange={(event) => setDiscount(event.target.value)}
            aria-describedby={`${REFERRAL_DISCOUNT_FIELD}-hint`}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor={REFERRAL_MIN_ORDER_FIELD} className="block font-semibold text-primary">
            Friend&apos;s minimum order (£)
          </label>
          <p id={`${REFERRAL_MIN_ORDER_FIELD}-hint`} className="text-sm text-primary-muted">
            Up to £100 of full-price items, and not lower than the discount.
          </p>
          <input
            id={REFERRAL_MIN_ORDER_FIELD}
            name={REFERRAL_MIN_ORDER_FIELD}
            inputMode="decimal"
            value={minOrder}
            onChange={(event) => setMinOrder(event.target.value)}
            aria-describedby={`${REFERRAL_MIN_ORDER_FIELD}-hint`}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor={REFERRAL_BONUS_POINTS_FIELD} className="block font-semibold text-primary">
            Referrer&apos;s bonus (points)
          </label>
          <p id={`${REFERRAL_BONUS_POINTS_FIELD}-hint`} className="text-sm text-primary-muted">
            0-1,000 points. 0 means no bonus.
          </p>
          <input
            id={REFERRAL_BONUS_POINTS_FIELD}
            name={REFERRAL_BONUS_POINTS_FIELD}
            inputMode="numeric"
            value={points}
            onChange={(event) => setPoints(event.target.value)}
            aria-describedby={`${REFERRAL_BONUS_POINTS_FIELD}-hint`}
            className={inputClass}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={pending}
            className="min-h-tap rounded-xl bg-action px-4 py-2 font-semibold text-white hover:bg-action-hover disabled:opacity-60 lg:min-h-0"
          >
            {pending ? "Saving…" : "Save referral offer"}
          </button>
          {state.saved && (
            <p role="status" className="text-sm text-primary-muted">
              Saved. {state.codesUpdated} referral {state.codesUpdated === 1 ? "code" : "codes"}{" "}
              updated.
            </p>
          )}
          {state.error && (
            <p role="alert" className="text-sm text-danger">
              {state.error}
            </p>
          )}
        </div>
      </form>
    </section>
  );
}
