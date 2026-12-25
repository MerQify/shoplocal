import { timeStorefrontRender } from "@/lib/storefront-render-timing";
import { Fragment, Suspense, type ReactNode } from "react";
import { headers } from "next/headers";
import { getStorefrontSession } from "@/lib/storefront-session";
import { getRewardsDataForUser } from "@/lib/rewards-service";
import { resolveThemeComponents } from "@/components/themes/resolve";
import { FloatingContact } from "@/components/layout/FloatingContact";
import { AssistantLauncherProvider } from "@/components/assistant/AssistantLauncher";
import { getEmailEnv, getPlatformBrandingEnv, readOptional } from "@/lib/config";
import { emailDomain } from "@/lib/email/policy";
import { isOwnDomainHost } from "@/lib/client-setup/sender-suggestion";
import { CookieBanner } from "@/components/consent/CookieBanner";
import { QuickViewProvider } from "@/components/product/quick-view-context";
import { QuickViewDrawer } from "@/components/product/QuickViewDrawer";
import { CartFeedbackProvider } from "@/components/cart/CartFeedback";
import { RewardsLauncher } from "@/components/rewards/RewardsLauncher";
import { PromotionWidget } from "@/components/promotions/PromotionWidget";
import { brandStyle } from "@/lib/vendor-theme";
import type { VendorProfile } from "@/lib/repositories/vendor";
import { getActiveSlotAssetsForVendor } from "@/lib/category-assets-service";
import { ActiveSlotIconsProvider } from "@/components/icons/ActiveSlotIconsProvider";

/**
 * Shared storefront chrome (P8.5f) — header, footer, cookie banner, and the
 * vendor's brand tokens. Extracted out of `app/(storefront)/layout.tsx` so
 * `app/(landing)/layout.tsx` can render the identical chrome for `/` while
 * passing `isLanding={true}` into `Header`, without duplicating any markup.
 */
export async function StorefrontChrome({
  children,
  profile,
  isLanding,
}: {
  children: ReactNode;
  profile: VendorProfile;
  isLanding: boolean;
}) {
  const [requestHeaders, activeSlotIcons] = await Promise.all([
    headers(),
    timeStorefrontRender("chrome.icons", () => getActiveSlotAssetsForVendor(profile.id)).catch(
      () => ({}),
    ),
  ]);
  const host = requestHeaders.get("host") ?? "";
  const proto = requestHeaders.get("x-forwarded-proto") ?? "https";
  const baseUrl = `${proto}://${host}`;
  // #1015 — from the profile already loaded above: no query added to the page render. One value for
  // both FloatingContact and the footer's channel row (#1060), so they always list the same set.
  const assistantAvailable = profile.assistantEnabled && profile.whatsappNumber !== null;
  const platformBranding = getPlatformBrandingEnv();
  // #1409 — judged from the host the shopper is on, so it costs no query. The platform domain is
  // EMAIL_FROM's, the same source the Client Setup sender suggestion uses.
  const platformDomain = emailDomain(readOptional(getEmailEnv)?.EMAIL_FROM ?? "") || undefined;
  const ownDomain = isOwnDomainHost(host.toLowerCase(), platformDomain);

  // The homepage has no product tiles that open quick view.
  const QuickViewBoundary = isLanding ? Fragment : QuickViewProvider;
  const theme = resolveThemeComponents(profile.activeThemeKey);
  const ThemeHeader = theme.Header;
  const ThemeFooter = theme.Footer;

  return (
    <ActiveSlotIconsProvider initialIcons={activeSlotIcons}>
      <QuickViewBoundary>
        <div
          style={brandStyle(profile.primitives)}
          data-theme={theme.key}
          data-font={profile.fontPreset}
          className="flex min-h-screen flex-col"
        >
          {/*
          #956 — inside the brand-style div, not around it: the feedback region
          is painted with `bg-primary`, and `brandStyle()` sets that token inline
          here, so outside this div SriMart would get the :root (Aheed) colour.
        */}
          <CartFeedbackProvider>
            {/* #1060 — one help-assistant panel, opened from FloatingContact or the footer. */}
            <AssistantLauncherProvider vendorName={profile.name}>
              <ThemeHeader isLanding={isLanding} />
              <div className="flex-1">{children}</div>
              {/* #1055 — vendor-configured footer; every value comes from `profile` (no extra query). */}
              <ThemeFooter
                profile={profile}
                platformName={platformBranding.PLATFORM_NAME}
                platformTagline={platformBranding.PLATFORM_TAGLINE}
                platformBrandingTerminology={
                  profile.platformBrandingTerminology ||
                  platformBranding.PLATFORM_BRANDING_TERMINOLOGY
                }
                assistantAvailable={assistantAvailable}
                ownDomain={ownDomain}
              />
              {/* #1872 — hidden while the Ending Soon panel is open (`data-offers-open` on <html>), so
                  the two never stack on the right edge. `contents` keeps the wrapper out of layout. */}
              <div className="contents [html[data-offers-open]_&]:hidden">
                <FloatingContact
                  vendorName={profile.name}
                  facebookUrl={profile.facebookUrl}
                  instagramUrl={profile.instagramUrl}
                  whatsappNumber={profile.whatsappNumber}
                  whatsappCommunityUrl={profile.whatsappCommunityUrl}
                  assistantAvailable={assistantAvailable}
                />
              </div>
            </AssistantLauncherProvider>
            {/* #1872 — shop pages only; it decides that itself from the pathname, because this chrome
                also serves the basket, checkout and account pages. */}
            <PromotionWidget />
            <CookieBanner />
            {!isLanding && <QuickViewDrawer />}
            {/* #1872 — below 768 px the open Ending Soon panel spans most of the width, so the
                bottom-left rewards control steps aside while it is open. */}
            <div className="contents max-md:[html[data-offers-open]_&]:hidden">
              <Suspense fallback={null}>
                <StorefrontRewards baseUrl={baseUrl} vendorName={profile.name} />
              </Suspense>
            </div>
          </CartFeedbackProvider>
        </div>
      </QuickViewBoundary>
    </ActiveSlotIconsProvider>
  );
}

// The floating rewards control can arrive after the storefront has rendered.
async function StorefrontRewards({ baseUrl, vendorName }: { baseUrl: string; vendorName: string }) {
  const session = await getStorefrontSession();
  const initialData = await timeStorefrontRender("chrome.rewards", () =>
    getRewardsDataForUser(session?.user?.id ?? null, baseUrl),
  );
  if (!initialData.loyaltyEnabled) return null;

  return <RewardsLauncher initialData={initialData} vendorName={vendorName} />;
}
