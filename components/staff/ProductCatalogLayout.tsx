"use client";

import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { useBodyScrollLock } from "@/components/staff/use-body-scroll-lock";

interface FilterDialogContextValue {
  open: () => void;
  activeFilterCount: number;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
}

const FilterDialogContext = createContext<FilterDialogContextValue>({
  open: () => {},
  activeFilterCount: 0,
  triggerRef: { current: null },
});

export function useFilterDialog() {
  return useContext(FilterDialogContext);
}

/**
 * #1788 R2 — the Filters button. Place it anywhere inside ProductCatalogLayout (the page puts it in
 * the Quick views row); it opens the filters dialog at every screen size.
 */
export function FilterToggleBtn() {
  const { open, activeFilterCount, triggerRef } = useFilterDialog();
  return (
    <button
      ref={triggerRef}
      type="button"
      onClick={open}
      aria-haspopup="dialog"
      className="inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-white px-3 py-1 text-xs font-semibold text-primary hover:bg-surface-muted transition motion-reduce:active:scale-100"
    >
      <Icon name="sliders-horizontal" className="h-3.5 w-3.5 text-primary-muted" />
      <span>Filters</span>
      {activeFilterCount > 0 && (
        <span className="rounded-full bg-action px-1.5 py-0.2 text-[10px] font-bold text-white">
          {activeFilterCount}
        </span>
      )}
    </button>
  );
}

/**
 * Layout for the staff products catalogue (#1788). The product area takes the full width; the
 * filter form (`sidebar`) opens in a modal from FilterToggleBtn, styled like the image quick view.
 * The form is mounted only while the dialog is open, so its `defaultValue`s are the URL's again on
 * every open and Cancel needs no state of its own (R5).
 */
export function ProductCatalogLayout({
  sidebar,
  children,
  activeFilterCount = 0,
  isFiltered = false,
}: {
  sidebar: React.ReactNode;
  children: React.ReactNode;
  activeFilterCount?: number;
  isFiltered?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useBodyScrollLock(isOpen);

  function close() {
    setIsOpen(false);
    triggerRef.current?.focus();
  }

  useEffect(() => {
    if (!isOpen) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen]);

  return (
    <FilterDialogContext.Provider
      value={{ open: () => setIsOpen(true), activeFilterCount, triggerRef }}
    >
      <div className="mt-4 w-full min-w-0 space-y-4">{children}</div>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white p-5 text-primary shadow-2xl space-y-4"
          >
            <div className="sticky -top-5 z-10 -mx-5 -mt-5 flex items-center justify-between gap-3 border-b border-black/10 bg-white px-5 pt-5 pb-3">
              <h3 id={titleId} className="flex items-center gap-2 text-lg font-bold leading-tight">
                <Icon name="sliders-horizontal" className="h-4 w-4 text-primary" />
                <span>Filters</span>
                {activeFilterCount > 0 && (
                  <span className="inline-flex items-center justify-center rounded-full bg-action/10 px-2 py-0.5 text-xs font-bold text-action">
                    {activeFilterCount}
                  </span>
                )}
              </h3>
              <div className="flex items-center gap-3">
                {isFiltered && (
                  <Link
                    href="/staff/products"
                    onClick={() => setIsOpen(false)}
                    className="text-xs font-semibold text-action hover:underline"
                  >
                    Clear all
                  </Link>
                )}
                <button
                  ref={closeRef}
                  type="button"
                  onClick={close}
                  className="rounded-xl border border-black/10 px-3 py-1.5 text-xs font-semibold hover:bg-surface-muted"
                >
                  Close
                </button>
              </div>
            </div>

            {sidebar}

            <button
              type="button"
              onClick={close}
              className="w-full rounded-2xl border border-black/10 px-4 py-2.5 text-sm font-semibold hover:bg-surface-muted"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </FilterDialogContext.Provider>
  );
}
