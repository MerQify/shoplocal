"use client";

import { useQuickView, type BundleQuickViewData } from "@/components/product/quick-view-context";
import {
  QuickViewCardButtons,
  QuickViewTitleLink,
} from "@/components/product/QuickViewCardTriggers";

/**
 * #1897 — the product card's Quick View triggers, for a Value Bundle. `BundleCard` stays a server
 * component and places these client islands in its image box and title. Since #1904 they are thin
 * wrappers over the shared `QuickViewCardTriggers`, which deal cards use too.
 */

/** The desktop hover overlay and the mobile eye button, for the card's image box. */
export function BundleQuickViewButtons({ bundle }: { bundle: BundleQuickViewData }) {
  const { openBundleQuickView } = useQuickView();
  return <QuickViewCardButtons name={bundle.name} onOpen={() => openBundleQuickView(bundle)} />;
}

/**
 * The name, a real link to `/bundles/<slug>` so a new tab, a crawler and no-JavaScript still reach
 * the page. A plain left click opens Quick View instead; a modified or middle click is left alone.
 */
export function BundleQuickViewNameLink({ bundle }: { bundle: BundleQuickViewData }) {
  const { openBundleQuickView } = useQuickView();
  return (
    <QuickViewTitleLink
      href={`/bundles/${bundle.slug}`}
      onOpen={() => openBundleQuickView(bundle)}
      className="hover:text-action hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action rounded-xs"
    >
      {bundle.name}
    </QuickViewTitleLink>
  );
}
