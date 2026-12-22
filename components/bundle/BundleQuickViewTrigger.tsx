"use client";

import Link from "next/link";
import type { MouseEvent } from "react";
import { Icon } from "@/components/icons/Icon";
import { useQuickView, type BundleQuickViewData } from "@/components/product/quick-view-context";

/**
 * #1897 — the product card's Quick View triggers, for a Value Bundle. `BundleCard` stays a server
 * component and places these client islands in its image box and title; the classes and hit areas
 * are `ProductCard`'s, so a bundle opens exactly like a product does.
 */

/** The desktop hover overlay and the mobile eye button, for the card's image box. */
export function BundleQuickViewButtons({ bundle }: { bundle: BundleQuickViewData }) {
  const { openBundleQuickView } = useQuickView();
  const open = (event: MouseEvent) => {
    event.preventDefault();
    openBundleQuickView(bundle);
  };

  return (
    <>
      {/* Desktop: revealed on card hover and on keyboard focus. */}
      <div className="skew-card-inner absolute inset-0 hidden sm:flex items-center justify-center bg-black/25 opacity-0 transition-opacity duration-300 ease-in-out group-hover:opacity-100 focus-within:opacity-100 pointer-events-none group-hover:pointer-events-auto focus-within:pointer-events-auto z-20">
        <button
          type="button"
          onClick={open}
          className="flex items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-1.5 text-xs font-bold text-primary shadow-md backdrop-blur-xs transition-transform duration-200 hover:scale-105 motion-reduce:hover:scale-100 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action"
        >
          <Icon name="eye" className="h-3.5 w-3.5" />
          <span>Quick View</span>
        </button>
      </div>

      {/* Mobile / touch: the 44px (`tap`) button holds a 28px circle, as on the product card. */}
      <button
        type="button"
        onClick={open}
        aria-label={`Quick view ${bundle.name}`}
        className="group/qv sm:hidden absolute top-0 right-0 z-20 flex size-tap items-center justify-center rounded-full"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-primary shadow-md backdrop-blur-xs transition group-active/qv:scale-95 motion-reduce:group-active/qv:scale-100">
          <Icon name="eye" className="h-4 w-4" />
        </span>
      </button>
    </>
  );
}

/**
 * The name, a real link to `/bundles/<slug>` so a new tab, a crawler and no-JavaScript still reach
 * the page. A plain left-click opens Quick View instead; a modified or middle click is left alone.
 */
export function BundleQuickViewNameLink({ bundle }: { bundle: BundleQuickViewData }) {
  const { openBundleQuickView } = useQuickView();

  return (
    <Link
      href={`/bundles/${bundle.slug}`}
      onClick={(event) => {
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }
        event.preventDefault();
        openBundleQuickView(bundle);
      }}
      className="hover:text-action hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action rounded-xs"
    >
      {bundle.name}
    </Link>
  );
}
