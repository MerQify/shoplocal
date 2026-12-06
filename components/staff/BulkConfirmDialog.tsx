"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { useBodyScrollLock } from "@/components/staff/use-body-scroll-lock";

/** One item in a confirmation list: what it is, and what will change on it. */
export interface BulkConfirmRow {
  id: string;
  name: string;
  /** "10 → 25", "£2.49 → £2.74", "Halal: No → Yes" — the change this item will get. */
  change: string;
  /** Short notes shown under the row, e.g. "on offer, was £3.00". */
  notes?: readonly string[];
}

/** R17 — at most this many rows are listed; the rest are counted, never dropped from the apply. */
export const BULK_CONFIRM_VISIBLE_ROWS = 50;

/**
 * #1786 R17–R18 — the "check before you commit" step for the /staff/products sticky bar. It writes
 * nothing itself: Cancel (or Escape, or the backdrop) calls `onCancel`, and only the Apply button
 * calls `onApply`, which runs the action exactly as it ran before this dialog existed.
 */
export function BulkConfirmDialog({
  title,
  summary,
  rows,
  applyLabel,
  pending = false,
  applyDisabled = false,
  onApply,
  onCancel,
  children,
}: {
  title: string;
  summary: string;
  rows: readonly BulkConfirmRow[];
  applyLabel: string;
  pending?: boolean;
  applyDisabled?: boolean;
  onApply: () => void;
  onCancel: () => void;
  /** Extra content above the list (warnings, skipped items). */
  children?: ReactNode;
}) {
  const titleId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  useBodyScrollLock(true);

  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const visible = rows.slice(0, BULK_CONFIRM_VISIBLE_ROWS);
  const hidden = rows.length - visible.length;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white p-6 text-primary shadow-2xl space-y-4"
      >
        <div className="border-b border-black/10 pb-3">
          <h3 id={titleId} className="text-lg font-bold text-primary">
            {title}
          </h3>
          <p className="text-sm text-primary-muted">{summary}</p>
        </div>

        {children}

        <ul className="divide-y divide-black/5 rounded-xl border border-black/10 text-sm">
          {visible.map((row) => (
            <li key={row.id} className="px-3 py-2">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate font-medium">{row.name}</span>
                <span className="shrink-0 font-semibold tabular-nums">{row.change}</span>
              </div>
              {row.notes && row.notes.length > 0 && (
                <ul className="mt-0.5 text-xs font-semibold text-amber-700">
                  {row.notes.map((note) => (
                    <li key={note}>⚠ {note}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
        {hidden > 0 && (
          <p className="text-xs text-primary-muted">
            and {hidden} more — all {rows.length} are included.
          </p>
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="rounded-2xl border border-black/10 px-4 py-2 text-sm font-semibold text-primary hover:bg-surface-muted"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onApply}
            disabled={pending || applyDisabled}
            className="rounded-2xl bg-action px-5 py-2 text-sm font-bold text-white transition hover:bg-action/90 disabled:opacity-50"
          >
            {pending ? "Applying…" : applyLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
