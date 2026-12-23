"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { ImageWithFallback } from "@/components/ui/ImageWithFallback";
import { EXCLUDES_OFFERS_NOTE } from "@/lib/discount-eligibility";
import { UrgencyBadge } from "@/components/promotions/UrgencyBadge";
import type { WidgetPromotion } from "@/lib/promotion-widget";
import type { FestiveBonusCard } from "@/lib/festive-bonus";
import { IconMedallion } from "@/components/icons/IconMedallion";
import { openRewardsPanel } from "@/lib/rewards-events";
import { useQuickView } from "@/components/product/quick-view-context";
import { QuickViewEyeButton } from "@/components/product/QuickViewCardTriggers";
import { DEAL_BUTTON_CLASSES } from "@/lib/deal-button";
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

/** #1910 R6 — one panel entry: the festive bonus card, or a deal. */
type PanelEntry =
  | { kind: "bonus"; id: string; fingerprint: string; bonus: FestiveBonusCard }
  | { kind: "deal"; id: string; fingerprint: string; deal: WidgetPromotion };

/** Space kept clear below the panel for the floating basket button (its 24-32 px inset, its height, 8 px). */
const BASKET_CLEARANCE_PX = 96;
/** Gap kept between the sticky header and the panel's top edge (R18). */
const HEADER_GAP_PX = 8;

/**
 * #1872, #1896 — the Ending Soon panel: deals the data proves will end, in their last 14 days, each
 * with its urgency badge (`lib/promotion-placement.ts`), soonest first and cut to the store's limit
 * by `GET /api/promotions/widget`, and fetched after the page has rendered.
 *
 * - A vertical "Ending Soon" tab sits fixed in the middle of the right edge on every device; the
 *   panel slides out from the right with the tab attached to its left edge (owner decisions,
 *   20 Dec 2026). The tab is slimmer on phones, with a hit area of at least 44 px.
 * - Shown on the home page only (`isWidgetRoute`, #1906); one instance, mounted in
 *   `StorefrontChrome`. The Shop page has its own Ending Soon row instead.
 * - Opens by itself once per browser session on the home page (`isAutoExpandRoute`), and only once
 *   the cookie banner has been answered. Opening by itself never moves focus.
 * - `z-30`: below the sticky header's `z-40` layer, which holds the cart drawer and the floating
 *   basket button, so both always cover it (`specs/design-system.md`, layer order).
 * - Non-modal: no focus trap, the page stays usable (`specs/design-system.md`, "Modal surfaces").
 *   While closed the panel is `invisible`, so nothing in it can take focus off-screen.
 * - While open it sets `data-offers-open` on `<html>`, which `StorefrontChrome` uses to hide the
 *   contact control everywhere and the rewards control below 768 px. In turn the whole widget hides
 *   while the contact menu is open (`data-contact-open`), whose buttons would cover the tab.
 * - Each deal states its end in UK time; nothing counts down. No text sits over the picture (#657).
 * - #1910 — while a festive bonus period runs, the bonus card is the first entry, on top of the
 *   store's deal limit. It counts in the tab and "Deal X of N", can be hidden for the session like a
 *   deal, and its "See rewards" closes this panel and opens the Rewards panel. With no deals, the
 *   bonus alone still renders the tab.
 */
export function PromotionWidget() {
  const pathname = usePathname();
  const onWidgetRoute = isWidgetRoute(pathname);
  const [promotions, setPromotions] = useState<WidgetPromotion[]>([]);
  const [bonus, setBonus] = useState<FestiveBonusCard | null>(null);
  const [session, setSession] = useState<WidgetSessionState>(EMPTY_WIDGET_SESSION);
  const [expanded, setExpanded] = useState(false);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [maxHeight, setMaxHeight] = useState<number | null>(null);
  const focusTarget = useRef<"heading" | "tab" | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const tabRef = useRef<HTMLButtonElement>(null);
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const headingId = useId();
  const panelId = useId();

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
      .then((res) =>
        res.ok
          ? (res.json() as Promise<{
              promotions?: WidgetPromotion[];
              bonus?: FestiveBonusCard | null;
            }>)
          : null,
      )
      .then((data) => {
        setPromotions(data?.promotions ?? []);
        setBonus(data?.bonus ?? null);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setPromotions([]);
          setBonus(null);
        }
      });
    return () => controller.abort();
  }, [pathname, onWidgetRoute]);

  const entries: PanelEntry[] = [
    ...(bonus
      ? [{ kind: "bonus" as const, id: bonus.id, fingerprint: bonus.fingerprint, bonus }]
      : []),
    ...promotions.map((deal) => ({
      kind: "deal" as const,
      id: deal.id,
      fingerprint: deal.fingerprint,
      deal,
    })),
  ];
  const visible = entries.filter((e) => !isPromotionHidden(session, e.id, e.fingerprint));
  const foundIndex = visible.findIndex((p) => p.id === currentId);
  const index = foundIndex === -1 ? 0 : foundIndex;
  const shown = visible[index] ?? null;
  const deal = shown?.kind === "deal" ? shown.deal : null;
  // #1904 R7 — the shown deal opens in the same Quick View as the Shop page's deal cards.
  const { openDealQuickView } = useQuickView();
  const openShown = () => {
    if (!deal) return;
    openDealQuickView({
      id: deal.id,
      headline: deal.headline,
      subtitle: deal.subtitle,
      badgeText: deal.badgeText,
      urgency: deal.urgency,
      ctaLabel: deal.ctaLabel,
      href: deal.href,
      imageUrl: deal.imageUrl,
      altText: deal.altText,
      endsLabel: deal.endsLabel,
      addMoreLabel: deal.addMoreLabel,
      excludesOffers: deal.excludesOffers,
    });
  };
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

  // The panel is centred on the viewport's middle, like the tab, so its height is capped to keep
  // its top below the sticky header and its bottom above the floating basket button (R18).
  useEffect(() => {
    if (!renders) return;
    const measure = () => {
      const headerBottom = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
      const half = window.innerHeight / 2;
      const above = half - Math.max(headerBottom, 0) - HEADER_GAP_PX;
      const below = half - BASKET_CLEARANCE_PX;
      setMaxHeight(Math.max(160, Math.floor(2 * Math.min(above, below))));
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { passive: true });
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure);
    };
  }, [renders]);

  // Focus moves only when the shopper asked: into the panel on opening from the tab, back to the
  // tab on closing from inside. Never on the automatic opening.
  useEffect(() => {
    const target = focusTarget.current;
    focusTarget.current = null;
    if (target === "heading") headingRef.current?.focus();
    if (target === "tab") tabRef.current?.focus();
  });

  const close = useCallback(() => {
    if (panelRef.current?.contains(document.activeElement)) focusTarget.current = "tab";
    setExpanded(false);
  }, []);

  const toggleFromTab = () => {
    if (open) {
      setExpanded(false);
      return;
    }
    focusTarget.current = "heading";
    setExpanded(true);
  };

  const go = (delta: number) => {
    const next = visible[index + delta];
    if (next) setCurrentId(next.id);
  };

  // #1910 R8 — closes this panel (focus is not sent back to the tab: the Rewards panel takes over).
  const seeRewards = () => {
    setExpanded(false);
    openRewardsPanel();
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

  const panelStyle: CSSProperties | undefined =
    maxHeight === null ? undefined : { maxHeight: `${maxHeight}px` };

  return (
    // One fixed strip on the right edge: the tab, then the panel. Closed, the strip is pushed right
    // by everything but the tab, so only the tab shows; open, it slides fully into view.
    <div
      className={`fixed right-0 top-1/2 z-30 flex -translate-y-1/2 items-center [html[data-contact-open]_&]:hidden motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out ${
        open ? "translate-x-0" : "translate-x-[calc(100%-2rem)] md:translate-x-[calc(100%-2.75rem)]"
      }`}
    >
      <button
        ref={tabRef}
        type="button"
        onClick={toggleFromTab}
        aria-label={`Ending soon deals (${count})`}
        aria-expanded={open}
        aria-controls={panelId}
        className={`relative flex w-8 shrink-0 flex-col items-center gap-2 rounded-l-2xl bg-action py-3 text-white shadow-[0_8px_30px_rgb(0,0,0,0.2)] before:absolute before:inset-y-0 before:-left-3 before:w-3 before:content-[''] hover:bg-action-hover motion-safe:transition-[transform,background-color] motion-safe:duration-200 motion-safe:ease-out md:w-11 md:py-4 md:before:hidden ${
          open ? "" : "motion-safe:hover:-translate-x-1"
        }`}
      >
        <Icon name={open ? "chevron-right" : "chevron-left"} className="h-4 w-4 md:h-5 md:w-5" />
        <span
          aria-hidden
          className="flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1 text-[11px] font-bold text-action md:h-6 md:min-w-6 md:text-xs"
        >
          {count}
        </span>
        <span
          aria-hidden
          className="text-xs font-extrabold uppercase tracking-widest [writing-mode:vertical-rl] md:text-sm"
        >
          Ending Soon
        </span>
      </button>

      {/* Escape closes the panel from any control inside it, and a sideways swipe on it changes the
          deal; both have button equivalents (Close ending soon deals, Previous/Next deal). */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <div
        ref={panelRef}
        id={panelId}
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
        style={panelStyle}
        className={`flex w-[min(calc(88vw-2rem),360px)] touch-pan-y flex-col overflow-hidden rounded-l-2xl border border-r-0 border-black/10 bg-white text-primary shadow-[0_8px_30px_rgb(0,0,0,0.25)] md:w-[400px] md:max-xl:landscape:w-[560px] ${
          // Visible at once on opening, so focus can move to the heading straight away; on closing
          // it stays visible until the slide-out ends, then nothing off-screen can take focus.
          open
            ? "visible"
            : "invisible motion-safe:transition-[visibility] motion-safe:duration-300"
        }`}
      >
        <div className="flex items-center justify-between gap-2 px-4 pt-3">
          <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-widest text-action">
            <Icon name="ticket-percent" className="h-4 w-4" />
            Ending Soon
          </p>
          <button
            type="button"
            onClick={close}
            aria-label="Close ending soon deals"
            className="flex h-11 w-11 items-center justify-center rounded-full text-primary hover:bg-surface-muted motion-safe:transition-colors"
          >
            <Icon name="x" className="h-5 w-5" />
          </button>
        </div>

        <div className="thin-scrollbar min-h-0 flex-1 overflow-y-auto pb-4">
          <div
            key={shown.id}
            className="flex flex-col gap-3 px-4 motion-safe:animate-[deal-fade_200ms_ease-out] md:max-xl:landscape:flex-row md:max-xl:landscape:items-start"
          >
            {shown.kind === "bonus" && (
              <>
                <div className="relative flex h-28 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-surface-muted md:h-40 md:max-xl:landscape:h-44 md:max-xl:landscape:w-56">
                  {/* #1913 — the period's own picture, fitted; the medallion without one. */}
                  {shown.bonus.imageUrl ? (
                    <ImageWithFallback
                      src={shown.bonus.imageUrl}
                      alt=""
                      className="h-full w-full object-contain"
                      fallback={<IconMedallion icon3d="rewards-coin" size={72} decorative />}
                    />
                  ) : (
                    <IconMedallion icon3d="rewards-coin" size={72} decorative />
                  )}
                </div>
                <div className="min-w-0 space-y-2">
                  {shown.bonus.urgency && (
                    <div className="flex flex-wrap gap-1.5">
                      <UrgencyBadge tier={shown.bonus.urgency} />
                    </div>
                  )}
                  <h2
                    id={headingId}
                    ref={headingRef}
                    tabIndex={-1}
                    className="text-lg font-extrabold leading-tight outline-none focus-visible:ring-2 focus-visible:ring-action"
                  >
                    {shown.bonus.headline}
                  </h2>
                  <ul className="space-y-1 text-sm text-primary-muted">
                    {shown.bonus.tierLines.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-primary">
                    <Icon name="clock" className="h-4 w-4" />
                    {shown.bonus.endsLabel}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button type="button" onClick={seeRewards} className={DEAL_BUTTON_CLASSES}>
                      See rewards
                      <Icon name="arrow-right" className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={hideShown}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-primary-muted hover:bg-surface-muted hover:text-primary motion-safe:transition-colors"
                    >
                      <Icon name="eye-off" className="h-4 w-4" />
                      Hide this bonus
                    </button>
                  </div>
                </div>
              </>
            )}
            {deal && (
              <>
                {deal.imageUrl && (
                  <div className="relative flex h-28 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-surface-muted md:h-40 md:max-xl:landscape:h-44 md:max-xl:landscape:w-56">
                    <ImageWithFallback
                      src={deal.imageUrl}
                      alt={deal.altText ?? ""}
                      className="h-full w-full object-contain"
                      fallback={null}
                    />
                    {/* #1904 — at every width: the panel has no hover overlay to stand in for it. */}
                    <QuickViewEyeButton name={deal.headline} onOpen={openShown} />
                  </div>
                )}
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    <UrgencyBadge tier={deal.urgency} />
                    {deal.badgeText && (
                      <span className="inline-block rounded-full bg-action px-2.5 py-1 text-xs font-bold text-white">
                        {deal.badgeText}
                      </span>
                    )}
                  </div>
                  <div className="flex items-start gap-1">
                    <h2
                      id={headingId}
                      ref={headingRef}
                      tabIndex={-1}
                      className="min-w-0 flex-1 text-lg font-extrabold leading-tight outline-none focus-visible:ring-2 focus-visible:ring-action"
                    >
                      {/* #1904 R7 — the title opens Quick View, like a card's title. The heading still
                        names the panel (aria-labelledby), so the eye button stays outside it. */}
                      <button
                        type="button"
                        onClick={openShown}
                        className="text-left hover:text-action hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action rounded-xs"
                      >
                        {deal.headline}
                      </button>
                    </h2>
                    {!deal.imageUrl && (
                      <span className="relative block size-tap shrink-0">
                        <QuickViewEyeButton name={deal.headline} onOpen={openShown} />
                      </span>
                    )}
                  </div>
                  {deal.subtitle && <p className="text-sm text-primary-muted">{deal.subtitle}</p>}
                  {deal.endsLabel && (
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-primary">
                      <Icon name="clock" className="h-4 w-4" />
                      {deal.endsLabel}
                    </p>
                  )}
                  {deal.addMoreLabel && (
                    <p className="text-sm font-semibold text-action">{deal.addMoreLabel}</p>
                  )}
                  {deal.excludesOffers && (
                    <p className="text-xs text-primary-muted">{EXCLUDES_OFFERS_NOTE}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Link href={deal.href} prefetch={false} className={DEAL_BUTTON_CLASSES}>
                      {deal.ctaLabel}
                      <Icon name="arrow-right" className="h-4 w-4" />
                    </Link>
                    <button
                      type="button"
                      onClick={hideShown}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-primary-muted hover:bg-surface-muted hover:text-primary motion-safe:transition-colors"
                    >
                      <Icon name="eye-off" className="h-4 w-4" />
                      Hide this deal
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {count > 1 && (
          <div className="flex items-center justify-between gap-2 border-t border-black/5 px-4 py-2">
            <button
              type="button"
              onClick={() => go(-1)}
              disabled={index === 0}
              aria-label="Previous deal"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-black/10 hover:bg-surface-muted disabled:opacity-40 motion-safe:transition-colors"
            >
              <Icon name="chevron-left" className="h-5 w-5" />
            </button>
            <p aria-live="polite" className="text-sm font-semibold text-primary-muted">
              Deal {index + 1} of {count}
            </p>
            <button
              type="button"
              onClick={() => go(1)}
              disabled={index === count - 1}
              aria-label="Next deal"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-black/10 hover:bg-surface-muted disabled:opacity-40 motion-safe:transition-colors"
            >
              <Icon name="chevron-right" className="h-5 w-5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
