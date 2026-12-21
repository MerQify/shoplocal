"use client";

import { useActionState } from "react";
import { saveEndingSoonSettings } from "@/features/admin/ending-soon";
import {
  ENDING_SOON_MAX_DEALS_FIELD,
  ENDING_SOON_MAX_DEALS_MAX,
  ENDING_SOON_MAX_DEALS_MIN,
  initialEndingSoonSettingsState,
} from "@/lib/ending-soon-settings";

/** The `/staff/storefront` "Most Ending Soon deals shown" field (#1896 R22). */
export function EndingSoonSettingsForm({ maxDeals }: { maxDeals: number }) {
  const [state, formAction, pending] = useActionState(
    saveEndingSoonSettings,
    initialEndingSoonSettingsState,
  );

  return (
    <form action={formAction} className="space-y-3">
      <div>
        <label htmlFor={ENDING_SOON_MAX_DEALS_FIELD} className="block font-semibold text-primary">
          Most Ending Soon deals shown
        </label>
        <p id={`${ENDING_SOON_MAX_DEALS_FIELD}-hint`} className="text-sm text-primary-muted">
          How many deals ending in the next 14 days the Ending Soon panel and the Shop page show,
          soonest first. Deals beyond this wait until earlier ones end.
        </p>
        <input
          id={ENDING_SOON_MAX_DEALS_FIELD}
          type="number"
          name={ENDING_SOON_MAX_DEALS_FIELD}
          min={ENDING_SOON_MAX_DEALS_MIN}
          max={ENDING_SOON_MAX_DEALS_MAX}
          step={1}
          defaultValue={maxDeals}
          aria-describedby={`${ENDING_SOON_MAX_DEALS_FIELD}-hint`}
          className="mt-2 w-24 rounded-lg border border-black/20 px-3 py-2"
        />
      </div>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-xl bg-action px-4 py-2 font-semibold text-white hover:bg-action-hover disabled:opacity-60"
        >
          {pending ? "Saving…" : "Save"}
        </button>
        {state.saved && <p className="text-sm text-primary-muted">Saved.</p>}
        {state.error && (
          <p role="alert" className="text-sm text-danger">
            {state.error}
          </p>
        )}
      </div>
    </form>
  );
}
