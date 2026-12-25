import { redirect } from "next/navigation";
import { requireVendorRole } from "@/lib/auth-rbac";
import { fetchVendorProfile } from "@/lib/vendor-service";
import { ALL_THEMES } from "@/lib/themes/registry";
import { PageContainer } from "@/components/layout/PageContainer";
import { PanelRefusal } from "@/components/staff/PanelRefusal";
import { ThemeGalleryClient } from "@/components/staff/ThemeGalleryClient";

export const dynamic = "force-dynamic";

export default async function ThemesAdminPage() {
  const auth = await requireVendorRole("ADMIN");
  if (!auth.ok) {
    if (auth.status === 401) redirect("/login");
    return (
      <PanelRefusal
        title="Store admins only"
        message="You're signed in, but your account doesn't have permission to manage this store's themes."
      />
    );
  }

  const profile = await fetchVendorProfile(auth.vendorId);
  if (!profile) {
    return <div className="p-8">Vendor profile not found.</div>;
  }

  return (
    <PageContainer width="wide">
      <div className="mb-8">
        <h1 className="text-3xl font-extrabold text-black">Storefront Themes</h1>
        <p className="mt-1 text-sm text-black/60">
          Choose a storefront layout, preview designs with your live branding, and customise
          typography and homepage sections.
        </p>
      </div>

      <ThemeGalleryClient
        themes={ALL_THEMES}
        initialSettings={{
          activeThemeKey: profile.activeThemeKey,
          fontPreset: profile.fontPreset,
          heroStyle: profile.heroStyle,
          showPromoStrip: profile.showPromoStrip,
          showDietaryBadges: profile.showDietaryBadges,
          showTrustStrip: profile.showTrustStrip,
        }}
        primitives={profile.primitives}
        storeName={profile.name}
      />
    </PageContainer>
  );
}
