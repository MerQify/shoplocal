"use client";

import { useState } from "react";
import { BULK_PRODUCTS_FORM_ID } from "@/lib/product-restriction-form";
import { BulkPricePanel } from "@/components/staff/BulkPricePanel";
import { Icon } from "@/components/icons/Icon";

/**
 * #1786 R11 — "Change prices" in the /staff/products toolbar, so a rule can be applied to every
 * item matching the filters without first selecting anything (the sticky bar only appears once
 * something is selected). Any ticked rows are read at open time, so "Selected items" still works.
 */
export function BulkPriceLauncher({
  filteredTotal,
  filterQuery,
}: {
  filteredTotal: number;
  filterQuery: string;
}) {
  const [selectedIds, setSelectedIds] = useState<string[] | null>(null);

  function open() {
    const ticked = document.querySelectorAll<HTMLInputElement>(
      `input[type="checkbox"][name="productId"][form="${BULK_PRODUCTS_FORM_ID}"]:checked`,
    );
    setSelectedIds(Array.from(ticked, (box) => box.value));
  }

  return (
    <>
      <button
        type="button"
        onClick={open}
        className="inline-flex items-center gap-1.5 rounded-xl border border-black/10 bg-white px-3 py-2 text-sm font-semibold text-primary hover:bg-surface-muted"
      >
        <Icon name="tag" className="h-4 w-4" />
        Change prices
      </button>
      {selectedIds && (
        <BulkPricePanel
          selectedIds={selectedIds}
          filteredTotal={filteredTotal}
          filterQuery={filterQuery}
          onClose={() => setSelectedIds(null)}
        />
      )}
    </>
  );
}
