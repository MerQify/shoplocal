"use client";

import Link from "next/link";
import { addBundleToCart } from "@/features/cart/add-bundle-to-cart";
import { formatPrice } from "@/components/product/format-price";
import { ImageWithFallback } from "@/components/ui/ImageWithFallback";
import { IconMedallion } from "@/components/icons/IconMedallion";
import {
  availableBundleItems,
  bundleAddLabel,
  bundleRegularPence,
  bundleSavingPence,
  bundleTotalPence,
} from "@/lib/bundle-pricing";
import type { BundleQuickViewData } from "@/components/product/quick-view-context";

/** The bundle card's placeholder, at the drawer's image size. */
function NoBundleImage() {
  return (
    <div className="flex h-full w-full items-center justify-center bg-surface-muted">
      <IconMedallion icon="package" size={40} decorative />
    </div>
  );
}

/**
 * #1897 — a Value Bundle in the Quick View drawer, the body `QuickViewDrawer` renders in bundle
 * mode. Everything comes from the card that opened it, so nothing is fetched. The prices and the
 * button label use the same `lib/bundle-pricing.ts` functions as `BundleCard`, so the drawer always
 * agrees with the card and with what checkout charges. The form is the card's own
 * `addBundleToCart` POST.
 */
export function BundleQuickViewContent({ bundle }: { bundle: BundleQuickViewData }) {
  const available = availableBundleItems(bundle.items);
  const totalPence = bundleTotalPence(bundle.items);
  const regularPence = bundleRegularPence(bundle.items);
  const savingPence = bundleSavingPence(bundle.items);
  const unitCount = available.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="flex flex-col gap-6">
      <div className="aspect-4/3 w-full overflow-hidden rounded-2xl bg-surface-muted">
        {bundle.imageUrl ? (
          <ImageWithFallback
            src={bundle.imageUrl}
            alt={bundle.altText ?? ""}
            className="h-full w-full object-cover"
            fallback={<NoBundleImage />}
          />
        ) : (
          <NoBundleImage />
        )}
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-xl sm:text-2xl font-bold text-primary">{bundle.name}</h3>
        {bundle.tagline && <p className="text-sm text-primary-muted">{bundle.tagline}</p>}
      </div>

      <ul className="space-y-1.5 text-sm text-primary-muted" aria-label="In this offer">
        {available.map((item) => (
          <li key={item.productId}>
            <span className="font-semibold text-primary">{item.quantity} ×</span> {item.name}
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-1 border-t border-black/10 pt-4">
        <div className="flex flex-wrap items-baseline gap-2">
          <span className="text-2xl font-extrabold text-primary">{formatPrice(totalPence)}</span>
          {savingPence > 0 && (
            <span className="text-sm text-black/60 line-through">{formatPrice(regularPence)}</span>
          )}
        </div>
        {savingPence > 0 && (
          <p className="text-sm font-semibold text-action">Save {formatPrice(savingPence)}</p>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <form action={addBundleToCart}>
          <input type="hidden" name="bundleId" value={bundle.id} />
          <button
            type="submit"
            data-tap-surface="bundle-quick-view"
            className="flex w-full min-h-tap items-center justify-center rounded-xl bg-action px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-action-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2"
          >
            {bundleAddLabel(savingPence, unitCount)}
          </button>
        </form>
        <Link
          href={`/bundles/${bundle.slug}`}
          className="inline-flex min-h-tap items-center justify-center rounded-xs text-sm font-bold text-action hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action lg:min-h-0"
        >
          View full details
        </Link>
      </div>
    </div>
  );
}
