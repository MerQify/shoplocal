/**
 * #1889 — which basket lines a discount code may take money off. Pure: no database, no request
 * context, so every rule is provable from a unit test and the preview, the charged order, checkout
 * auto-apply and the Ending Soon panel all reach the same answer (`lib/repositories/discounts.ts`
 * loads the facts; this module decides).
 *
 * Owner rule (20 Dec 2026): a code does not stack on a line that is already discounted. A line is
 * skipped, first match wins, when it is:
 *   1. "out-of-scope"    — outside the code's own promotion target (the pre-#1889 narrowing);
 *   2. "was-price"       — the product's `originalPrice` is above its `basePrice`;
 *   3. "multi-buy"       — the line is charged below `basePrice × quantity`. A bundle is not a basket
 *                          line (`addBundleToCart` adds its products one by one) and its whole saving
 *                          is its products' multi-buy tiers (`lib/bundle-pricing.ts`), so this is how
 *                          a bundle saving is recognised;
 *   4. "other-promotion" — a product another live promotion with its OWN code targets.
 * Rule 4 never applies to a line inside the code's own scope: a "20% off Rice" code still works on
 * rice. Rules 2 and 3 apply to every line, so nothing ever stacks on a reduced price.
 */

export type LineSkipReason = "out-of-scope" | "was-price" | "multi-buy" | "other-promotion";

export interface EligibilityLine {
  productId: string;
  quantity: number;
  lineTotalPence: number;
}

export interface EligibilityProduct {
  /** Pence — `Product.basePrice`, read at evaluation time. */
  basePrice: number;
  /** Pence — `Product.originalPrice`; a was-price only when above `basePrice`. */
  originalPrice: number | null;
  categoryId: string;
  /** The product's category's parent, for the one-level department rule. */
  parentCategoryId: string | null;
}

/** The three optional targets a `Promotion` row carries; none set means store-wide. */
export interface PromotionTarget {
  productId: string | null;
  categoryId: string | null;
  bundleId: string | null;
}

export type LineVerdict =
  | { productId: string; eligible: true }
  | { productId: string; eligible: false; reason: LineSkipReason };

export interface LineEligibility {
  lines: LineVerdict[];
  /** Sum of the eligible lines' `lineTotalPence`. */
  eligibleSubtotalPence: number;
  /** Lines inside the code's own scope, whether or not later rules skipped them. */
  inScopeCount: number;
}

/**
 * Whether a code of this kind is subject to these rules, so its advertising must say "Excludes items
 * already on offer and bundles." (#1889 R11). FREE_DELIVERY takes nothing off goods.
 */
export const EXCLUDES_OFFERS_NOTE = "Excludes items already on offer and bundles.";

export function codeExcludesOffers(kind: string | null | undefined): boolean {
  return kind === "PERCENTAGE" || kind === "FIXED_AMOUNT";
}

export function isStoreWide(p: PromotionTarget): boolean {
  return !p.productId && !p.categoryId && !p.bundleId;
}

/**
 * Whether `p` targets this product: its product, its department (the product's category or that
 * category's parent — the rule `previewCode` used before #1889), or one of its bundle's products.
 */
export function promotionTargetsProduct(
  p: PromotionTarget,
  productId: string,
  product: EligibilityProduct | undefined,
  bundleProducts: ReadonlyMap<string, readonly string[]>,
): boolean {
  if (p.productId && p.productId === productId) return true;
  if (p.categoryId && product) {
    if (product.categoryId === p.categoryId || product.parentCategoryId === p.categoryId) {
      return true;
    }
  }
  if (p.bundleId) return (bundleProducts.get(p.bundleId) ?? []).includes(productId);
  return false;
}

export function isWasPrice(product: EligibilityProduct): boolean {
  return product.originalPrice !== null && product.originalPrice > product.basePrice;
}

export function isMultiBuyLine(line: EligibilityLine, product: EligibilityProduct): boolean {
  return line.lineTotalPence < product.basePrice * line.quantity;
}

export interface LineEligibilityInput {
  lines: readonly EligibilityLine[];
  products: ReadonlyMap<string, EligibilityProduct>;
  /** The live promotions linked to the code being evaluated. */
  ownPromotions: readonly PromotionTarget[];
  /** Live promotions of the same vendor linked to a DIFFERENT code. Store-wide ones are ignored. */
  otherPromotions: readonly PromotionTarget[];
  /** bundleId → its constituent product ids, for every bundle either list targets. */
  bundleProducts: ReadonlyMap<string, readonly string[]>;
}

/**
 * The per-line verdicts and the eligible subtotal. A line whose product is missing from `products`
 * (deleted since it was added) is treated as out of scope: no facts, no discount.
 */
export function evaluateLineEligibility(input: LineEligibilityInput): LineEligibility {
  const storeWide = input.ownPromotions.length === 0 || input.ownPromotions.some(isStoreWide);
  const others = input.otherPromotions.filter((p) => !isStoreWide(p));

  let eligibleSubtotalPence = 0;
  let inScopeCount = 0;
  const lines = input.lines.map((line): LineVerdict => {
    const product = input.products.get(line.productId);
    const skip = (reason: LineSkipReason): LineVerdict => ({
      productId: line.productId,
      eligible: false,
      reason,
    });

    if (!product) return skip("out-of-scope");
    const inScope =
      storeWide ||
      input.ownPromotions.some((p) =>
        promotionTargetsProduct(p, line.productId, product, input.bundleProducts),
      );
    if (!inScope) return skip("out-of-scope");
    inScopeCount += 1;

    if (isWasPrice(product)) return skip("was-price");
    if (isMultiBuyLine(line, product)) return skip("multi-buy");

    // A line the code's OWN (non-store-wide) promotion targets is never "another promotion's".
    const ownTargeted =
      !storeWide &&
      input.ownPromotions.some((p) =>
        promotionTargetsProduct(p, line.productId, product, input.bundleProducts),
      );
    if (
      !ownTargeted &&
      others.some((p) => promotionTargetsProduct(p, line.productId, product, input.bundleProducts))
    ) {
      return skip("other-promotion");
    }

    eligibleSubtotalPence += line.lineTotalPence;
    return { productId: line.productId, eligible: true };
  });

  return { lines, eligibleSubtotalPence, inScopeCount };
}
