"use client";

import { useCallback, useEffect, useId, useRef, useState, type MouseEvent } from "react";
import Link from "next/link";
import { formatPrice } from "@/components/product/format-price";
import { ImageWithFallback } from "@/components/ui/ImageWithFallback";
import { composePublicUrl } from "@/lib/storage";
import { promotionBundleTotalPence, promotionHref, promotionLabel } from "@/lib/promotion-cta";
import { Icon } from "@/components/icons/Icon";
import type { PromotionRow } from "@/lib/repositories/promotions";
import { codeExcludesOffers, EXCLUDES_OFFERS_NOTE } from "@/lib/discount-eligibility";

const ROTATE_MS = 5000;

const PANEL_TONES = ["bg-primary", "bg-action", "bg-accent"] as const;

export function PromotionHero({
  promotions,
  cdnBaseUrl,
  newPromotionIds = [],
}: {
  promotions: readonly PromotionRow[];
  cdnBaseUrl: string | null;
  /**
   * #1872 (R30) — slides that started in the last three days, decided by the page at request time.
   * The carousel reads no clock for this, so server and client render the same.
   */
  newPromotionIds?: readonly string[];
}) {
  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(false);
  const [interactionPaused, setInteractionPaused] = useState(false);
  const [choiceMade, setChoiceMade] = useState(false);
  const reducedMotion = useRef(false);
  // #1871 — the one "enlarge picture" dialog for the whole carousel. `enlarged` is the index of the
  // promotion it shows; the opener is remembered so focus goes back to it on close.
  const [enlarged, setEnlarged] = useState<number | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLAnchorElement | null>(null);
  const dialogHeadingId = useId();

  const count = promotions.length;
  // #1896 R23 — the promotions plus one "More Deals" card at the end. Rotation, the dots and every
  // slide label count it; `HERO_PROMOTION_LIMIT` (12) still caps the promotions alone.
  const slides = count + 1;

  useEffect(() => {
    reducedMotion.current =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
    if (reducedMotion.current) setPaused(true);
  }, []);

  // An open picture stops rotation; on close the usual rules apply again, so a shopper who pressed
  // Pause (or has reduced motion on) stays paused.
  const rotating =
    slides >= 2 && !paused && enlarged === null && (choiceMade || !interactionPaused);

  useEffect(() => {
    if (!rotating) return;
    const timer = setInterval(() => setCurrent((prev) => (prev + 1) % slides), ROTATE_MS);
    return () => clearInterval(timer);
  }, [slides, rotating]);

  const go = useCallback(
    (delta: number) => setCurrent((prev) => (prev + delta + slides) % slides),
    [slides],
  );

  const openPicture = useCallback((event: MouseEvent<HTMLAnchorElement>, index: number) => {
    // Without JavaScript the control is a plain link to the picture; with it, the dialog.
    event.preventDefault();
    openerRef.current = event.currentTarget;
    setEnlarged(index);
    dialogRef.current?.showModal();
  }, []);

  const closePicture = useCallback(() => dialogRef.current?.close(), []);

  if (count === 0) return null;

  const shown = enlarged === null ? null : (promotions[enlarged] ?? null);
  const shownImageUrl =
    shown?.imageKey && cdnBaseUrl ? composePublicUrl(cdnBaseUrl, shown.imageKey) : null;

  return (
    <>
      <div
        className="relative h-full min-h-[300px] overflow-hidden rounded-3xl border border-black/10 shadow-lg"
        role="region"
        aria-roledescription="carousel"
        aria-label="Promotions carousel"
        onMouseEnter={() => setInteractionPaused(true)}
        onMouseLeave={() => setInteractionPaused(false)}
        onFocus={() => setInteractionPaused(true)}
        onBlur={() => setInteractionPaused(false)}
      >
        <div
          className="flex h-full transition-transform duration-700 ease-in-out"
          style={{ transform: `translateX(-${current * 100}%)` }}
        >
          {promotions.map((promo, index) => {
            const isCurrent = index === current;
            const imageUrl =
              promo.imageKey && cdnBaseUrl ? composePublicUrl(cdnBaseUrl, promo.imageKey) : null;

            // #1517 — destination, label and bundle price come from `lib/promotion-cta.ts`: a bundle
            // promotion lands on `/bundles/<slug>` ("Buy This Offer"), priced with the multi-buy tier
            // exactly as the bundle card and the cart do. (The old `/categories?bundle=<slug>` was read
            // by no page at all.)
            const ctaHref = promotionHref(promo);
            const ctaLabel = promotionLabel(promo);
            const bundleTotalPence = promotionBundleTotalPence(promo);

            // No `h-full` on the slide: a fixed height stops a flex item stretching, so when the
            // hero is stacked (below `lg`) each slide was only as tall as its own copy and a short
            // one left a bare band under its photo. Stretching makes every slide as tall as the track.
            return (
              <div
                key={promo.id}
                className={`dept-panel relative flex w-full shrink-0 flex-col justify-center overflow-hidden ${PANEL_TONES[index % PANEL_TONES.length]} p-6 md:p-10`}
                role="group"
                aria-roledescription="slide"
                aria-label={`${index + 1} of ${slides}`}
                aria-hidden={!isCurrent}
              >
                {imageUrl ? (
                  <>
                    <ImageWithFallback
                      src={imageUrl}
                      alt={promo.altText ?? promo.headline}
                      className="absolute inset-0 h-full w-full object-cover"
                      fallback={null}
                      fetchPriority={index === 0 ? "high" : "auto"}
                      loading={index === 0 ? "eager" : "lazy"}
                    />
                    <div
                      className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/50 to-black/20"
                      aria-hidden
                    />
                    {/* #1871 — the picture sits behind the copy and is cropped, so the shopper can
                      open the whole of it. */}
                    <a
                      href={imageUrl}
                      onClick={(event) => openPicture(event, index)}
                      tabIndex={isCurrent ? undefined : -1}
                      aria-label={`Enlarge picture: ${promo.headline}`}
                      className="absolute right-3 top-3 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-white/30 bg-black/40 text-white backdrop-blur-sm hover:bg-black/60"
                    >
                      <Icon name="expand" className="h-4 w-4" />
                    </a>
                  </>
                ) : (
                  <div
                    className="dept-chevron pointer-events-none absolute inset-y-0 right-0 w-1/2 bg-white/10"
                    aria-hidden
                  />
                )}

                <div className="relative z-10 flex flex-1 flex-col justify-between max-w-lg text-white space-y-4">
                  <div className="space-y-2">
                    <div className={`flex flex-wrap items-center gap-2 ${imageUrl ? "pr-12" : ""}`}>
                      {newPromotionIds.includes(promo.id) && (
                        <span className="inline-flex items-center rounded-full bg-white px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-primary shadow-sm">
                          New
                        </span>
                      )}
                      {promo.badgeText ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 border border-white/30 px-3 py-1 text-xs font-bold uppercase tracking-wider text-white backdrop-blur-sm">
                          <Icon name="sparkles" className="h-3 w-3 text-amber-300" />
                          {promo.badgeText}
                        </span>
                      ) : (
                        <span className="text-xs font-semibold tracking-wide text-white/80 uppercase">
                          Promotion {index + 1} of {count}
                        </span>
                      )}

                      {promo.discountCode && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-black/40 border border-white/20 px-2.5 py-0.5 text-xs font-mono font-bold text-amber-300">
                          Code: {promo.discountCode.code}
                        </span>
                      )}
                    </div>

                    <h2 className="text-2xl font-extrabold md:text-4xl leading-tight">
                      {promo.headline}
                    </h2>

                    {promo.subtitle && (
                      <p className="max-w-md text-sm md:text-base text-white/90 leading-relaxed">
                        {promo.subtitle}
                      </p>
                    )}
                    {/* #1889 R11 — a code-backed offer states its condition up front. */}
                    {codeExcludesOffers(promo.discountCode?.kind) && (
                      <p className="max-w-md text-xs text-white/80">{EXCLUDES_OFFERS_NOTE}</p>
                    )}
                  </div>

                  {/* Price or Offer Callout */}
                  {bundleTotalPence !== null && bundleTotalPence > 0 ? (
                    <div className="inline-flex flex-wrap items-baseline gap-2 rounded-xl bg-black/35 px-3 py-2 backdrop-blur w-fit">
                      <span className="text-xs text-white/80">Bundle from:</span>
                      <span className="text-lg font-extrabold text-white">
                        {formatPrice(bundleTotalPence)}
                      </span>
                    </div>
                  ) : promo.discountCode?.minSubtotalPence &&
                    promo.discountCode.minSubtotalPence > 0 ? (
                    <div className="inline-flex flex-wrap items-baseline gap-2 rounded-xl bg-black/35 px-3 py-1.5 backdrop-blur w-fit text-xs text-white/90">
                      <span>
                        Applies on orders over {formatPrice(promo.discountCode.minSubtotalPence)}
                      </span>
                    </div>
                  ) : null}

                  {/* Action CTA */}
                  <div className="pt-2">
                    <Link
                      href={ctaHref}
                      tabIndex={isCurrent ? undefined : -1}
                      className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-primary shadow-md transition-transform hover:bg-surface-muted active:scale-95 motion-reduce:active:scale-100"
                    >
                      {ctaLabel}
                      <Icon name="arrow-right" className="h-4 w-4" />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}

          {/* #1896 R23 — the last slide: every other deal is on the Shop page's "All deals". */}
          <div
            data-more-deals
            className={`dept-panel relative flex w-full shrink-0 flex-col justify-center overflow-hidden ${PANEL_TONES[count % PANEL_TONES.length]} p-6 md:p-10`}
            role="group"
            aria-roledescription="slide"
            aria-label={`${slides} of ${slides}`}
            aria-hidden={current !== count}
          >
            <div
              className="dept-chevron pointer-events-none absolute inset-y-0 right-0 w-1/2 bg-white/10"
              aria-hidden
            />
            <div className="relative z-10 max-w-lg space-y-4 text-white">
              <div className="space-y-2">
                <h2 className="flex items-center gap-2 text-2xl font-extrabold leading-tight md:text-4xl">
                  <Icon name="ticket-percent" className="h-6 w-6" />
                  More Deals
                </h2>
                <p className="max-w-md text-sm leading-relaxed text-white/90 md:text-base">
                  See every offer, including deals ending soon
                </p>
              </div>
              <div className="pt-2">
                <Link
                  href="/categories#all-deals"
                  tabIndex={current === count ? undefined : -1}
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-primary shadow-md transition-transform hover:bg-surface-muted active:scale-95 motion-reduce:active:scale-100"
                >
                  See all deals
                  <Icon name="arrow-right" className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Pause / Resume Controls & Indicator Dots - Outside slides so hidden slides never contain focusable controls */}
        {slides >= 2 && (
          <div className="absolute bottom-4 right-4 z-20 flex items-center gap-2 bg-black/30 backdrop-blur-sm px-3 py-1.5 rounded-full border border-white/10">
            <button
              type="button"
              onClick={() => {
                setChoiceMade(true);
                setPaused((prev) => !prev);
              }}
              aria-label={paused ? "Resume promotions rotation" : "Pause promotions rotation"}
              className="flex items-center justify-center min-w-[24px] min-h-[24px] text-white/80 hover:text-white"
            >
              <Icon name={paused ? "play" : "pause"} className="h-3.5 w-3.5" />
            </button>
            <div className="flex items-center gap-0.5">
              {Array.from({ length: slides }, (_, dotIdx) => (
                <button
                  key={dotIdx}
                  type="button"
                  onClick={() => setCurrent(dotIdx)}
                  aria-label={
                    dotIdx === count ? "Go to More Deals" : `Go to promotion ${dotIdx + 1}`
                  }
                  className="flex items-center justify-center min-w-[24px] min-h-[24px] p-1"
                >
                  <span
                    className={`block h-2 rounded-full transition-all ${
                      dotIdx === current ? "w-4 bg-white" : "w-2 bg-white/40"
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* One dialog for the carousel, outside the carousel region so focus inside it does not count
        as carousel focus. Native <dialog> + showModal() (Safari 15.4+) makes the page inert behind
        it and closes on Escape; specs/design-system.md "Modal surfaces". */}
      {/* The backdrop click is a mouse convenience; its keyboard equivalent is the native Escape
          (same exemption as LocationControl). */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/click-events-have-key-events */}
      <dialog
        ref={dialogRef}
        aria-modal="true"
        aria-labelledby={dialogHeadingId}
        onClose={() => {
          setEnlarged(null);
          openerRef.current?.focus();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) closePicture();
        }}
        className="m-auto w-[min(56rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border border-black/10 bg-white p-0 text-primary shadow-2xl backdrop:bg-black/70"
      >
        {/* A column capped at the dialog's own height: the text keeps its size and the picture
            shrinks (object-contain) into what is left, so the whole dialog fits a short window
            instead of scrolling the picture or the action off screen. The 2px is the dialog's
            border, which sits inside its max-height. */}
        <div className="relative flex max-h-[calc(100dvh-2rem-2px)] flex-col">
          <button
            type="button"
            onClick={closePicture}
            aria-label="Close picture"
            className="absolute right-2 top-2 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-primary shadow-md hover:bg-surface-muted"
          >
            <Icon name="x" className="h-5 w-5" />
          </button>
          {shownImageUrl && shown && (
            <ImageWithFallback
              src={shownImageUrl}
              alt={shown.altText ?? shown.headline}
              className="block min-h-0 w-full flex-initial bg-black object-contain"
              fallback={null}
            />
          )}
          <div className="shrink-0 space-y-3 p-5 sm:p-6">
            <h2 id={dialogHeadingId} className="text-xl font-extrabold leading-tight sm:text-2xl">
              {shown?.headline}
            </h2>
            {shown?.subtitle && (
              <p className="text-sm text-primary-muted sm:text-base">{shown.subtitle}</p>
            )}
            {shown && (
              <Link
                href={promotionHref(shown)}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-white shadow-md hover:opacity-90"
              >
                {promotionLabel(shown)}
                <Icon name="arrow-right" className="h-4 w-4" />
              </Link>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
