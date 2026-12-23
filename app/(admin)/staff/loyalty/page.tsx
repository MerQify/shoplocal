import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireVendorRole } from "@/lib/auth-rbac";
import { getLoyaltyRepository } from "@/lib/loyalty-service";
import { LoyaltyConfigForm } from "@/components/staff/LoyaltyConfigForm";
import { ReferralOfferForm } from "@/components/staff/ReferralOfferForm";
import { LoyaltyBonusForm } from "@/components/staff/LoyaltyBonusForm";
import { listBonusPeriods, listExampleAmounts } from "@/lib/loyalty-bonus-service";
import { DEFAULT_EXAMPLE_AMOUNTS_PENCE } from "@/lib/loyalty";
import { getReferralOffer } from "@/lib/referral-offer-service";
import { PanelRefusal } from "@/components/staff/PanelRefusal";
import { PageContainer } from "@/components/layout/PageContainer";
import { LoyaltyShopperPreview } from "@/components/staff/LoyaltyShopperPreview";
import { getLoyaltyRates } from "@/lib/rewards-service";
import { previewBonusCard } from "@/lib/loyalty-preview";
import { getCurrentVendorProfile } from "@/lib/vendor-service";
import { getEnv } from "@/lib/config";
import { composePublicUrl } from "@/lib/storage";

// Reads the session and this vendor's live config — must render per-request.
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Loyalty config" };

/**
 * Loyalty configuration (P5a, #135) — the mockup's admin-only Loyalty Config
 * tab, on the `/staff` segment P4b created.
 *
 * ADMIN only, unlike `/staff/orders` which also admits STAFF: advancing an order
 * is a packing-floor action, changing the earn rate is an owner decision with
 * money attached. The action behind the form re-checks this itself — this gate
 * protects the page, not the endpoint.
 */
export default async function StaffLoyaltyPage() {
  const auth = await requireVendorRole("ADMIN");
  if (!auth.ok) {
    if (auth.status === 401) redirect("/login");
    return (
      <PanelRefusal
        title="Store admins only"
        message="You're signed in, but your account doesn't have permission to change this store's loyalty settings."
      />
    );
  }

  const loyalty = getLoyaltyRepository();
  const [config, tiers, referralOffer, periods, exampleAmounts, profile] = await Promise.all([
    loyalty.config(),
    loyalty.tiers(),
    getReferralOffer(auth.vendorId),
    listBonusPeriods(auth.vendorId),
    listExampleAmounts(auth.vendorId),
    getCurrentVendorProfile(),
  ]);
  const cdn = getEnv().CDN_BASE_URL ?? null;
  // #1913 R9 — the shoppers' own data path (`getLoyaltyRates`, as the Rewards panel), only while
  // loyalty is on: with it off shoppers see no rewards card at all.
  const now = new Date();
  const rates = config.loyaltyEnabled
    ? await getLoyaltyRates(auth.vendorId, config, tiers, now)
    : null;
  const bonusCard = rates
    ? previewBonusCard({
        loyaltyEnabled: true,
        pointsPerPoundEarned: config.pointsPerPoundEarned,
        tiers,
        periods,
        today: rates.today,
        now,
        cdnBaseUrl: cdn,
      })
    : null;

  return (
    <PageContainer width="standard">
      <h1 className="mb-1 text-2xl font-semibold text-primary">Loyalty config</h1>
      <p className="mb-6 text-sm text-primary-muted">
        How this store&apos;s customers earn and spend points. Changes apply to future orders only —
        points already earned keep the rate they were earned at.
      </p>
      {rates && (
        <LoyaltyShopperPreview
          rates={rates}
          storeName={profile?.name ?? ""}
          bonusCard={bonusCard}
        />
      )}
      <LoyaltyConfigForm config={config} tiers={tiers} />
      {/* #1908 — bonus periods (when tier rates apply) and the worked-examples amounts; #1913 — each
          period's picture. */}
      <LoyaltyBonusForm
        periods={periods.map((p) => ({
          ...p,
          imageUrl: p.imageKey && cdn ? composePublicUrl(cdn, p.imageKey) : null,
        }))}
        exampleAmountsPence={
          exampleAmounts.length > 0 ? exampleAmounts : [...DEFAULT_EXAMPLE_AMOUNTS_PENCE]
        }
      />
      {/* #1902 — the referral offer: its own form, so it reports how many codes it updated. */}
      <ReferralOfferForm offer={referralOffer} />
    </PageContainer>
  );
}
