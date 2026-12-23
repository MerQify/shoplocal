"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { ProductDetail, ProductSummary } from "@/lib/repositories/products";
import type { ReviewSummary, ReviewInput } from "@/lib/repositories/reviews";
import type { BundleItemInput } from "@/lib/bundle-pricing";
import type { UrgencyTier } from "@/lib/promotion-placement";

export interface QuickViewApiResponse {
  product: ProductDetail;
  reviews: ReviewSummary[];
  existingReview: ReviewInput | null;
  currentUser: { id: string; name: string } | null;
  cdnBaseUrl: string;
}

/**
 * #1897 — a Value Bundle shown in the same drawer as a product. Everything the drawer needs is
 * already on the bundle card, so this is handed over whole and the drawer makes no request for it.
 */
export interface BundleQuickViewData {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  imageUrl: string | null;
  altText: string | null;
  items: BundleItemInput[];
}

/**
 * #1904 — a deal (a website promotion) shown in the same drawer as a product or a bundle. The card
 * already holds everything the drawer shows, so it is handed over whole and nothing is fetched.
 */
export interface DealQuickViewData {
  id: string;
  headline: string;
  subtitle: string | null;
  badgeText: string | null;
  urgency: UrgencyTier | null;
  ctaLabel: string;
  href: string;
  imageUrl: string | null;
  altText: string | null;
  /** "" when the deal has no end date. */
  endsLabel: string;
  addMoreLabel: string | null;
  excludesOffers: boolean;
}

export interface QuickViewContextValue {
  isOpen: boolean;
  activeSlug: string | null;
  initialProduct: ProductSummary | null;
  initialCdnBaseUrl: string;
  openQuickView: (
    slug: string,
    initialProduct?: ProductSummary | null,
    cdnBaseUrl?: string,
  ) => void;
  closeQuickView: () => void;
  /** #1897 — set while a bundle is open; a product and a bundle are never open together. */
  activeBundle: BundleQuickViewData | null;
  openBundleQuickView: (bundle: BundleQuickViewData) => void;
  /** #1904 — set while a deal is open; product, bundle and deal modes never overlap. */
  activeDeal: DealQuickViewData | null;
  openDealQuickView: (deal: DealQuickViewData) => void;
  prefetchQuickView: (slug: string) => void;
  getCached: (slug: string) => QuickViewApiResponse | null;
  setCached: (slug: string, data: QuickViewApiResponse) => void;
  getInFlight: (slug: string) => Promise<QuickViewApiResponse | null> | null;
}

const defaultValue: QuickViewContextValue = {
  isOpen: false,
  activeSlug: null,
  initialProduct: null,
  initialCdnBaseUrl: "",
  openQuickView: () => {},
  closeQuickView: () => {},
  activeBundle: null,
  openBundleQuickView: () => {},
  activeDeal: null,
  openDealQuickView: () => {},
  prefetchQuickView: () => {},
  getCached: () => null,
  setCached: () => {},
  getInFlight: () => null,
};

export const QuickViewContext = createContext<QuickViewContextValue>(defaultValue);

export function QuickViewProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  const [initialProduct, setInitialProduct] = useState<ProductSummary | null>(null);
  const [initialCdnBaseUrl, setInitialCdnBaseUrl] = useState<string>("");
  const [activeBundle, setActiveBundle] = useState<BundleQuickViewData | null>(null);
  const [activeDeal, setActiveDeal] = useState<DealQuickViewData | null>(null);
  const cacheRef = useRef<Map<string, QuickViewApiResponse>>(new Map());
  const inFlightRef = useRef<Map<string, Promise<QuickViewApiResponse | null>>>(new Map());

  const getCached = useCallback((slug: string): QuickViewApiResponse | null => {
    return cacheRef.current.get(slug) ?? null;
  }, []);

  const setCached = useCallback((slug: string, data: QuickViewApiResponse) => {
    cacheRef.current.set(slug, data);
  }, []);

  const getInFlight = useCallback((slug: string): Promise<QuickViewApiResponse | null> | null => {
    return inFlightRef.current.get(slug) ?? null;
  }, []);

  const prefetchQuickView = useCallback((slug: string) => {
    if (!slug || cacheRef.current.has(slug) || inFlightRef.current.has(slug)) return;
    const promise = fetch(`/api/products/quick-view?slug=${encodeURIComponent(slug)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (json && typeof json === "object" && "product" in json) {
          cacheRef.current.set(slug, json as QuickViewApiResponse);
        }
        inFlightRef.current.delete(slug);
        return json as QuickViewApiResponse | null;
      })
      .catch(() => {
        inFlightRef.current.delete(slug);
        return null;
      });
    inFlightRef.current.set(slug, promise);
  }, []);

  const openQuickView = useCallback(
    (slug: string, initial?: ProductSummary | null, cdnBaseUrl?: string) => {
      setActiveSlug(slug);
      setInitialProduct(initial ?? null);
      setInitialCdnBaseUrl(cdnBaseUrl ?? "");
      setActiveBundle(null);
      setActiveDeal(null);
      setIsOpen(true);
    },
    [],
  );

  const openBundleQuickView = useCallback((bundle: BundleQuickViewData) => {
    setActiveBundle(bundle);
    setActiveDeal(null);
    setActiveSlug(null);
    setInitialProduct(null);
    setIsOpen(true);
  }, []);

  const openDealQuickView = useCallback((deal: DealQuickViewData) => {
    setActiveDeal(deal);
    setActiveBundle(null);
    setActiveSlug(null);
    setInitialProduct(null);
    setIsOpen(true);
  }, []);

  const closeQuickView = useCallback(() => {
    setIsOpen(false);
    setActiveBundle(null);
    setActiveDeal(null);
  }, []);

  const value = useMemo<QuickViewContextValue>(
    () => ({
      isOpen,
      activeSlug,
      initialProduct,
      initialCdnBaseUrl,
      openQuickView,
      closeQuickView,
      activeBundle,
      openBundleQuickView,
      activeDeal,
      openDealQuickView,
      prefetchQuickView,
      getCached,
      setCached,
      getInFlight,
    }),
    [
      isOpen,
      activeSlug,
      initialProduct,
      initialCdnBaseUrl,
      openQuickView,
      closeQuickView,
      activeBundle,
      openBundleQuickView,
      activeDeal,
      openDealQuickView,
      prefetchQuickView,
      getCached,
      setCached,
      getInFlight,
    ],
  );

  return <QuickViewContext.Provider value={value}>{children}</QuickViewContext.Provider>;
}

export function useQuickView(): QuickViewContextValue {
  return useContext(QuickViewContext);
}
