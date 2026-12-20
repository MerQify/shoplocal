"use client";

import { useCallback, useEffect, useId, useRef, useState, type PointerEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { ImageWithFallback } from "@/components/ui/ImageWithFallback";
import type { WidgetPromotion } from "@/lib/promotion-widget";
import { isAutoExpandRoute, isWidgetRoute } from "@/lib/promotion-widget-routes";
import {
  EMPTY_WIDGET_SESSION,
  hidePromotion,
  isPromotionHidden,
  readWidgetSession,
  writeWidgetSession,
  type WidgetSessionState,
} from "@/lib/promotion-widget-session";
import { classifySwipe } from "@/lib/swipe";
import { CONSENT_CHANGE_EVENT, readBrowserConsent } from "@/lib/storage-keys";

/**
 * #1872 — the corner offers widget: store-wide campaigns and discount-code promotions, ranked for
 * this visitor by `GET /api/promotions/widget`, fetched after the page has rendered.
 *
 * - Shown only on shop pages (`isWidgetRoute`); one instance, mounted in `StorefrontChrome`.
 * - Opens by itself once per browser session (the `PROMO_WIDGET_COOKIE` flag), only on home,
 *   department and search pages (`isAutoExpandRoute`), so it never covers a product's add-to-basket
 *   control unasked, and only once the cookie banner has been answered, so the two never compete.
 *   Opening by itself never moves focus.
 * - `z-30`: below the sticky header's `z-40` layer, which holds the cart drawer and the floating
 *   basket button, so both always cover the widget (`specs/design-system.md`, layer order).
 * - Non-modal: no focus trap, the page stays usable (`specs/design-system.md`, "Modal surfaces").
 * - While open it sets `data-offers-open` on `<html>`, which `StorefrontChrome` uses to hide the
 *   contact control everywhere and the rewards control below 768 px.
 * - No text sits over the picture, so contrast never depends on the image (#657).
 */
export function PromotionWidget() {
  const pathname = usePathname();
  const onWidgetRoute = isWidgetRoute(pathname);
  const [promotions, setPromotions] = useState<WidgetPromotion[]>([]);
  const [session, setSession] = useState<WidgetSessionState>(EMPTY_WIDGET_SESSION);
  const [expanded, setExpanded] = useState(false);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const focusTarget = useRef<"heading" | "tab" | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const tabRef = useRef<HTMLButtonElement>(null);
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const headingId = useId();

  // Fetched after mount, and again on each move to another shop page. Never server-rendered.
  useEffect(() => {
    if (!onWidgetRoute) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- leaving the shop pages
      setExpanded(false);
      return;
    }
    const controller = new AbortController();
    setSession(readWidgetSession());
    fetch("/api/promotions/widget", { cache: "no-store", signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<{ promotions?: WidgetPromotion[] }>) : null))
      .then((data) => setPromotions(data?.promotions ?? []))
      .catch(() => {
        if (!controller.signal.aborted) setPromotions([]);
      });
    return () => controller.abort();
  }, [pathname, onWidgetRoute]);

  const visible = promotions.filter((p) => !isPromotionHidden(session, p.id, p.fingerprint));
  const foundIndex = visible.findIndex((p) => p.id === currentId);
  const index = foundIndex === -1 ? 0 : foundIndex;
  const shown = visible[index] ?? null;
  const count = visible.length;
  const renders = onWidgetRoute && count > 0;
  const open = renders && expanded;
  const mayAutoExpand = renders && isAutoExpandRoute(pathname);

  // Opens by itself once per session, and not while the cookie banner is still asking.
  useEffect(() => {
    if (!mayAutoExpand || readWidgetSession().autoExpanded) return;
    const expandOnce = () => {
      const latest = readWidgetSession();
      if (latest.autoExpanded) return;
      const next = { ...latest, autoExpanded: true };
      writeWidgetSession(next);
      setSession(next);
      setExpanded(true);
    };
    if (readBrowserConsent() !== null) {
      expandOnce();
      return;
    }
    window.addEventListener(CONSENT_CHANGE_EVENT, expandOnce, { once: true });
    return () => window.removeEventListener(CONSENT_CHANGE_EVENT, expandOnce);
  }, [mayAutoExpand]);

  // Lets the chrome hide the floating controls the open panel would collide with.
  useEffect(() => {
    if (!open) return;
    document.documentElement.setAttribute("data-offers-open", "");
    return () => {
      document.documentElement.removeAttribute("data-offers-open");
    };
  }, [open]);

  // Focus moves only when the shopper asked: into the panel on opening from the tab, back to the
  // tab on closing from inside. Never on the automatic opening.
  useEffect(() => {
    const target = focusTarget.current;
    focusTarget.current = null;
    if (target === "heading") headingRef.current?.focus();
    if (target === "tab") tabRef.current?.focus();
  });

  const openFromTab = () => {
    focusTarget.current = "heading";
    setExpanded(true);
  };

  const close = useCallback(() => {
    if (panelRef.current?.contains(document.activeElement)) focusTarget.current = "tab";
    setExpanded(false);
  }, []);

  const go = (delta: number) => {
    const next = visible[index + delta];
    if (next) setCurrentId(next.id);
  };

  const hideShown = () => {
    if (!shown) return;
    const next = hidePromotion(readWidgetSession(), shown.id, shown.fingerprint);
    writeWidgetSession(next);
    setSession(next);
    const remaining = visible.filter((p) => p.id !== shown.id);
    setCurrentId(remaining[Math.min(index, remaining.length - 1)]?.id ?? null);
    if (remaining.length > 0) focusTarget.current = "heading";
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    dragStart.current = { x: event.clientX, y: event.clientY };
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const start = dragStart.current;
    dragStart.current = null;
    if (!start) return;
    const direction = classifySwipe(event.clientX - start.x, event.clientY - start.y);
    if (direction === "next") go(1);
    if (direction === "previous") go(-1);
  };

  if (!renders || !shown) return null;

  if (!open) {
    return (
      <button
        ref={tabRef}
        type="button"
        onClick={openFromTab}
        aria-label={`Show offers (${count})`}
        className="fixed right-0 bottom-[calc(9.5rem+env(safe-area-inset-bottom))] z-30 flex min-h-11 items-center gap-2 rounded-l-2xl rounded-tr-none bg-action py-2 pl-3 pr-4 text-sm font-bold text-white shadow-[0_8px_30px_rgb(0,0,0,0.2)] hover:bg-action-hover motion-safe:transition-colors sm:bottom-[calc(10.5rem+env(safe-area-inset-bottom))]"
      >
        {/* The folded corner. */}
        <span
          aria-hidden
          className="absolute right-0 top-0 h-3 w-3 bg-white/40 [clip-path:polygon(0_0,100%_100%,0_100%)]"
        />
        <Icon name="ticket-percent" className="h-5 w-5" />
        <span>Offers</span>
        <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-white px-1.5 text-xs text-action">
          {count}
        </span>
      </button>
    );
  }

  return (
    // Escape closes the panel from any control inside it, and a sideways swipe on it changes the
    // offer; both have button equivalents (Close offers, Previous/Next offer).
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="false"
      aria-labelledby={headingId}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          close();
        }
      }}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => (dragStart.current = null)}
      className="fixed inset-x-0 bottom-0 z-30 flex max-h-[60vh] touch-pan-y flex-col overflow-y-auto rounded-t-2xl border border-black/10 bg-white pb-[calc(5rem+env(safe-area-inset-bottom))] text-primary shadow-[0_-8px_30px_rgb(0,0,0,0.2)] md:inset-x-auto md:right-6 md:bottom-24 md:max-h-[calc(100dvh-16rem)] md:w-[400px] md:rounded-2xl md:pb-4 md:shadow-[0_8px_30px_rgb(0,0,0,0.25)] md:max-xl:landscape:max-h-[min(80vh,calc(100dvh-12rem))] md:max-xl:landscape:w-[560px]"
    >
      <div className="flex items-center justify-between gap-2 px-4 pt-3">
        <p className="text-xs font-bold uppercase tracking-wide text-primary-muted">Offers</p>
        <button
          type="button"
          onClick={close}
          aria-label="Close offers"
          className="flex h-11 w-11 items-center justify-center rounded-full text-primary hover:bg-surface-muted"
        >
          <Icon name="x" className="h-5 w-5" />
        </button>
      </div>

      <div className="flex flex-col gap-3 px-4 md:max-xl:landscape:flex-row md:max-xl:landscape:items-start">
        {shown.imageUrl && (
          <div className="flex h-28 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-surface-muted md:h-40 md:max-xl:landscape:h-44 md:max-xl:landscape:w-56">
            <ImageWithFallback
              src={shown.imageUrl}
              alt={shown.altText ?? ""}
              className="h-full w-full object-contain"
              fallback={null}
            />
          </div>
        )}
        <div className="min-w-0 space-y-2">
          {shown.badgeText && (
            <span className="inline-block rounded-full bg-action px-2.5 py-1 text-xs font-bold text-white">
              {shown.badgeText}
            </span>
          )}
          <h2
            id={headingId}
            ref={headingRef}
            tabIndex={-1}
            className="text-lg font-extrabold leading-tight outline-none focus-visible:ring-2 focus-visible:ring-action"
          >
            {shown.headline}
          </h2>
          {shown.subtitle && <p className="text-sm text-primary-muted">{shown.subtitle}</p>}
          {shown.addMoreLabel && (
            <p className="text-sm font-semibold text-action">{shown.addMoreLabel}</p>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Link
              href={shown.href}
              prefetch={false}
              className="inline-flex min-h-11 items-center rounded-xl bg-primary px-4 text-sm font-bold text-white hover:opacity-90"
            >
              {shown.ctaLabel}
            </Link>
            <button
              type="button"
              onClick={hideShown}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-primary-muted hover:bg-surface-muted hover:text-primary"
            >
              <Icon name="eye-off" className="h-4 w-4" />
              Hide this offer
            </button>
          </div>
        </div>
      </div>

      {count > 1 && (
        <div className="mt-3 flex items-center justify-between gap-2 px-4">
          <button
            type="button"
            onClick={() => go(-1)}
            disabled={index === 0}
            aria-label="Previous offer"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-black/10 hover:bg-surface-muted disabled:opacity-40"
          >
            <Icon name="chevron-left" className="h-5 w-5" />
          </button>
          <p aria-live="polite" className="text-sm font-semibold text-primary-muted">
            Offer {index + 1} of {count}
          </p>
          <button
            type="button"
            onClick={() => go(1)}
            disabled={index === count - 1}
            aria-label="Next offer"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-black/10 hover:bg-surface-muted disabled:opacity-40"
          >
            <Icon name="chevron-right" className="h-5 w-5" />
          </button>
        </div>
      )}
    </div>
  );
}
