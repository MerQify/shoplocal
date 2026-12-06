"use server";

import { revalidatePath } from "next/cache";
import { requireVendorRole } from "@/lib/auth-rbac";
import { listCategoriesForAdmin } from "@/lib/categories-service";
import { getBrandRepository } from "@/lib/brands-service";
import { bulkSetProductPrices, previewBulkPriceChange } from "@/lib/products-service";
import { parseStaffProductsQuery } from "@/lib/staff-products-query";
import { MAX_BULK_PRICE_ITEMS, parsePriceRule } from "@/lib/bulk-price";
import type {
  BulkPriceApplyResult,
  BulkPricePreview,
  BulkPriceTarget,
} from "@/lib/repositories/products";

/**
 * #1786 R11–R16 — "Change price" in /staff/products' sticky bar. STAFF and ADMIN, the same roles as
 * saveProduct. The vendor comes from the session; the repository scopes every id to it.
 *
 * "All items matching the current filters" arrives as the page's own filter query string and is
 * re-parsed here against this vendor's categories and brands, exactly as the page parses it — the
 * client never sends the list of ids for that scope.
 *
 * "use server": this file may export ONLY async functions (CLAUDE.md). The rule maths lives in
 * lib/bulk-price.ts.
 */

export interface BulkPriceRequest {
  mode: string;
  value: string;
  scope: "SELECTED" | "FILTERED";
  productIds?: string[];
  /** The page's filter query string (no leading "?"), for scope FILTERED. */
  filterQuery?: string;
}

function refusal(status: number): string {
  return status === 401
    ? "Your session has expired. Sign in again."
    : "Your account cannot change prices for this store.";
}

async function resolveTarget(vendorId: string, req: BulkPriceRequest): Promise<BulkPriceTarget> {
  if (req.scope === "SELECTED") {
    return { kind: "SELECTED", productIds: (req.productIds ?? []).filter(Boolean) };
  }
  const params = new URLSearchParams(req.filterQuery ?? "");
  const [categories, brands] = await Promise.all([
    listCategoriesForAdmin(vendorId),
    getBrandRepository().listSummaries(),
  ]);
  const get = (k: string) => params.get(k) ?? undefined;
  const query = parseStaffProductsQuery(
    {
      status: get("status"),
      q: get("q"),
      category: get("category"),
      restriction: get("restriction"),
      stock: get("stock"),
      needs: get("needs"),
      brand: get("brand"),
    },
    categories,
    brands,
  );
  return {
    kind: "FILTERED",
    filters: {
      search: query.search,
      isActive: query.isActive,
      categoryIds: query.categoryIds,
      restriction: query.restriction,
      stockMode: query.stockMode,
      needs: query.needs,
      brandId: query.brandId,
    },
  };
}

/** R12 — what the rule would do. Writes nothing. */
export async function previewBulkPriceAction(req: BulkPriceRequest): Promise<BulkPricePreview> {
  const auth = await requireVendorRole("STAFF", "ADMIN");
  if (!auth.ok) return { ok: false, error: refusal(auth.status) };
  const parsed = parsePriceRule(req.mode, req.value);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  if (req.scope === "SELECTED" && (req.productIds ?? []).length === 0) {
    return { ok: false, error: "Select at least one item." };
  }
  try {
    return await previewBulkPriceChange(
      auth.vendorId,
      parsed.rule,
      await resolveTarget(auth.vendorId, req),
    );
  } catch {
    return { ok: false, error: "Could not work out the new prices. Nothing was changed." };
  }
}

/** R13 — apply the previewed rule; refused whole if any price moved since the preview. */
export async function applyBulkPriceAction(input: {
  mode: string;
  value: string;
  items: { productId: string; expectedPence: number }[];
}): Promise<BulkPriceApplyResult> {
  const auth = await requireVendorRole("STAFF", "ADMIN");
  if (!auth.ok) return { ok: false, error: refusal(auth.status) };
  const parsed = parsePriceRule(input.mode, input.value);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const items = (input.items ?? []).filter(
    (i) => typeof i?.productId === "string" && Number.isInteger(i.expectedPence),
  );
  if (items.length === 0) return { ok: false, error: "No items to change." };
  if (items.length > MAX_BULK_PRICE_ITEMS) {
    return { ok: false, error: "Narrow the filters to 2,000 items or fewer." };
  }
  try {
    const result = await bulkSetProductPrices(auth.vendorId, parsed.rule, items);
    if (result.ok) {
      revalidatePath("/staff/products");
      revalidatePath("/staff/products/[id]", "page");
      revalidatePath("/products/[slug]", "page");
      revalidatePath("/categories", "layout");
      revalidatePath("/");
    }
    return result;
  } catch {
    return { ok: false, error: "Could not save the prices. Nothing was changed." };
  }
}
