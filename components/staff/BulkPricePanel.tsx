"use client";

import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useBodyScrollLock } from "@/components/staff/use-body-scroll-lock";
import { applyBulkPriceAction, previewBulkPriceAction } from "@/features/admin/bulk-price";
import {
  MAX_BULK_PRICE_ITEMS,
  PRICE_RULE_LABELS,
  PRICE_RULE_MODES,
  describePriceRule,
  isPercentMode,
  parsePriceRule,
  type PriceRuleMode,
} from "@/lib/bulk-price";
import type { BulkPricePreviewItem, BulkPriceWarning } from "@/lib/repositories/products";
import { formatPrice } from "@/components/product/format-price";
import { BulkConfirmDialog, type BulkConfirmRow } from "@/components/staff/BulkConfirmDialog";
import { inputClass, labelClass } from "@/lib/form-classes";

/** R12a — one warning as staff read it. */
export function describeBulkPriceWarning(w: BulkPriceWarning): string {
  switch (w.kind) {
    case "OFFER":
      return w.ends
        ? `offer ends (was ${formatPrice(w.originalPrice)})`
        : `on offer, was ${formatPrice(w.originalPrice)}`;
    case "MULTIBUY":
      return `multibuy ${w.groupQuantity} for ${formatPrice(w.groupPricePence)}${
        w.noLongerSaving ? " — no longer a saving" : ""
      }`;
    case "PROMOTION":
      return `in promotion “${w.headline}”`;
    case "BUNDLE":
      return `in bundle “${w.name}”`;
  }
}

type Scope = "SELECTED" | "FILTERED";

/**
 * #1786 R11–R16 — "Change price" for /staff/products. Three steps, and only the last writes:
 * the rule form, the server preview (current → new, skipped items, offer/promotion warnings), then
 * Apply, which the server refuses whole if any price moved since the preview.
 */
export function BulkPricePanel({
  selectedIds,
  filteredTotal,
  filterQuery,
  onClose,
}: {
  selectedIds: readonly string[];
  filteredTotal: number;
  filterQuery: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const formTitleId = useId();
  useBodyScrollLock(true);
  const [mode, setMode] = useState<PriceRuleMode>("SET");
  const [value, setValue] = useState("");
  const [scope, setScope] = useState<Scope>(selectedIds.length > 0 ? "SELECTED" : "FILTERED");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [preview, setPreview] = useState<BulkPricePreviewItem[] | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (preview) return; // the confirmation dialog handles its own Escape
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [preview, onClose]);

  const tooMany = filteredTotal > MAX_BULK_PRICE_ITEMS;
  const parsed = value.trim() === "" ? null : parsePriceRule(mode, value);

  async function runPreview() {
    setError(null);
    const check = parsePriceRule(mode, value);
    if (!check.ok) return setError(check.error);
    if (scope === "FILTERED" && tooMany) {
      return setError("Narrow the filters to 2,000 items or fewer.");
    }
    setPending(true);
    try {
      const result = await previewBulkPriceAction({
        mode,
        value,
        scope,
        productIds: scope === "SELECTED" ? [...selectedIds] : undefined,
        filterQuery: scope === "FILTERED" ? filterQuery : undefined,
      });
      if (!result.ok) setError(result.error);
      else setPreview(result.items);
    } finally {
      setPending(false);
    }
  }

  async function runApply() {
    if (!preview) return;
    setPending(true);
    try {
      const result = await applyBulkPriceAction({
        mode,
        value,
        items: preview.map((i) => ({ productId: i.productId, expectedPence: i.currentPence })),
      });
      if (!result.ok) {
        setPreview(null);
        setError(result.error);
        return;
      }
      setPreview(null);
      setDone(
        `${result.updated} ${result.updated === 1 ? "price" : "prices"} updated, ${result.skipped} skipped`,
      );
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  if (preview) {
    const changing = preview.filter((i) => i.newPence !== null);
    const skipped = preview.filter((i) => i.newPence === null);
    const warned = changing.filter((i) => i.warnings.length > 0).length;
    const rows: BulkConfirmRow[] = changing.map((i) => ({
      id: i.productId,
      name: i.name,
      change: `${formatPrice(i.currentPence)} → ${formatPrice(i.newPence!)}`,
      notes: i.warnings.map(describeBulkPriceWarning),
    }));
    const rule = parsed?.ok ? describePriceRule(parsed.rule) : "";
    return (
      <BulkConfirmDialog
        title="Confirm price change"
        summary={`${rule} on ${preview.length} ${preview.length === 1 ? "item" : "items"}: ${changing.length} will change, ${skipped.length} skipped.`}
        rows={rows}
        applyLabel={`Apply to ${changing.length} ${changing.length === 1 ? "item" : "items"}${
          warned > 0 ? ` (${warned} with offers or promotions)` : ""
        }`}
        pending={pending}
        applyDisabled={changing.length === 0}
        onApply={runApply}
        onCancel={() => setPreview(null)}
      >
        {warned > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            <strong>
              {warned} {warned === 1 ? "item is" : "items are"} on offer, in a multibuy, a promotion
              or a bundle.
            </strong>{" "}
            Check them below. Multibuy deals, promotions and bundles are not changed by this; an
            offer ends where the new price is no longer below the was-price.
          </div>
        )}
        {skipped.length > 0 && (
          <div className="rounded-xl bg-danger-tint p-3 space-y-1">
            <p className="text-xs font-bold uppercase tracking-wide text-danger">Will be skipped</p>
            <ul className="text-xs text-danger space-y-0.5 max-h-32 overflow-y-auto">
              {skipped.map((i) => (
                <li key={i.productId}>
                  • {i.name} ({formatPrice(i.currentPence)}): {i.skipReason}
                </li>
              ))}
            </ul>
          </div>
        )}
      </BulkConfirmDialog>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={formTitleId}
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white p-6 text-primary shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 id={formTitleId} className="text-lg font-bold">
            Change price
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1 text-xs font-bold text-primary-muted hover:bg-surface-muted"
          >
            ✕
          </button>
        </div>

        {done && (
          <p
            role="status"
            className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700"
          >
            {done}
          </p>
        )}

        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void runPreview();
          }}
        >
          <div>
            <label className={labelClass} htmlFor="bulk-price-mode">
              How to change it
            </label>
            <select
              id="bulk-price-mode"
              value={mode}
              onChange={(e) => {
                setMode(e.target.value as PriceRuleMode);
                setError(null);
              }}
              className={inputClass}
            >
              {PRICE_RULE_MODES.map((m) => (
                <option key={m} value={m}>
                  {PRICE_RULE_LABELS[m]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="bulk-price-value">
              {isPercentMode(mode) ? "Percentage" : "Amount in pounds"}
            </label>
            <input
              id="bulk-price-value"
              inputMode="decimal"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                setError(null);
              }}
              placeholder={isPercentMode(mode) ? "10" : "2.49"}
              className={inputClass}
              aria-invalid={parsed !== null && !parsed.ok}
            />
          </div>
          <fieldset className="space-y-2">
            <legend className={labelClass}>Apply to</legend>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="bulk-price-scope"
                checked={scope === "SELECTED"}
                disabled={selectedIds.length === 0}
                onChange={() => setScope("SELECTED")}
              />
              Selected items ({selectedIds.length})
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="bulk-price-scope"
                checked={scope === "FILTERED"}
                onChange={() => setScope("FILTERED")}
              />
              All items matching the current filters ({filteredTotal})
            </label>
            {scope === "FILTERED" && tooMany && (
              <p className="text-xs font-semibold text-danger">
                Narrow the filters to 2,000 items or fewer.
              </p>
            )}
          </fieldset>

          {(error ?? (parsed && !parsed.ok ? parsed.error : null)) && (
            <p role="alert" className="text-sm font-semibold text-danger">
              {error ?? (parsed && !parsed.ok ? parsed.error : null)}
            </p>
          )}

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-2xl border border-black/10 px-4 py-2 text-sm font-semibold hover:bg-surface-muted"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={pending || !parsed?.ok || (scope === "FILTERED" && tooMany)}
              className="rounded-2xl bg-action px-5 py-2 text-sm font-bold text-white hover:bg-action/90 disabled:opacity-50"
            >
              {pending ? "Working out prices…" : "Preview changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
