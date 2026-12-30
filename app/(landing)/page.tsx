import { getCurrentVendorProfile } from "@/lib/vendor-service";
import { PageContainer } from "@/components/layout/PageContainer";
import { loadThemeHomeProps } from "@/components/themes/home-data";
import { resolveThemeComponents } from "@/components/themes/resolve";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const profile = await getCurrentVendorProfile();
  const name = profile?.name ?? "Aheed Food Centre";
  return { title: profile?.tagline ? `${name} — ${profile.tagline}` : name };
}

/**
 * The storefront homepage. #1925: which homepage renders is the vendor's theme
 * (`VendorConfig.activeThemeKey`, resolved in `components/themes/resolve.ts`); every theme gets the
 * same data from `loadThemeHomeProps`. The classic body that used to live here is
 * `components/themes/classic-grocery/ClassicHomePage.tsx`.
 */
export default async function HomePage() {
  const props = await loadThemeHomeProps(getCurrentVendorProfile());
  const { HomePage: ThemeHomePage } = resolveThemeComponents(props.profile?.activeThemeKey);

  return (
    <PageContainer width="wide" padY="tight" className="space-y-8">
      <ThemeHomePage {...props} />
    </PageContainer>
  );
}
