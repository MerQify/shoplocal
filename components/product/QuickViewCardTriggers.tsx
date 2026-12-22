"use client";

import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";
import { Icon } from "@/components/icons/Icon";

/**
 * #1904 — the product card's Quick View triggers, shared by every shopper detail card that is not a
 * `ProductCard` itself (bundles since #1897, deals since #1904), so each opens the drawer exactly the
 * same way. The classes and hit areas are `ProductCard`'s: a desktop hover overlay button and a 44px
 * (`size-tap`) mobile eye button for the card's picture box, and a title link.
 */

/** The desktop hover overlay and the mobile eye button. Place inside the card's `relative` picture box. */
export function QuickViewCardButtons({ name, onOpen }: { name: string; onOpen: () => void }) {
  const open = (event: MouseEvent) => {
    event.preventDefault();
    onOpen();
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
      <QuickViewEyeButton name={name} onOpen={onOpen} className="sm:hidden" />
    </>
  );
}

/**
 * The 44px eye button on its own, top-right of a `relative` box. `className` adds visibility rules
 * (the cards hide it from `sm` up, where the hover overlay takes over; the Ending Soon panel shows it
 * at every width).
 */
export function QuickViewEyeButton({
  name,
  onOpen,
  className = "",
}: {
  name: string;
  onOpen: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.preventDefault();
        onOpen();
      }}
      aria-label={`Quick view ${name}`}
      className={`group/qv absolute top-0 right-0 z-20 flex size-tap items-center justify-center rounded-full ${className}`}
    >
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-primary shadow-md backdrop-blur-xs transition group-active/qv:scale-95 motion-reduce:group-active/qv:scale-100">
        <Icon name="eye" className="h-4 w-4" />
      </span>
    </button>
  );
}

/**
 * The card's title, a real link so a new tab, a crawler and no-JavaScript still reach the page. A
 * plain left click opens Quick View instead; a modified or middle click is left alone.
 */
export function QuickViewTitleLink({
  href,
  onOpen,
  className,
  children,
}: {
  href: string;
  onOpen: () => void;
  className: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      prefetch={false}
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
        onOpen();
      }}
      className={className}
    >
      {children}
    </Link>
  );
}
