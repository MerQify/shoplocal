import { notFound, redirect } from "next/navigation";
import { requireVendorRole } from "@/lib/auth-rbac";
import { fetchVendorProfile } from "@/lib/vendor-service";
import { brandStyle } from "@/lib/vendor-theme";
import { getThemeManifest } from "@/lib/themes/registry";
import { PageContainer } from "@/components/layout/PageContainer";
import { PanelRefusal } from "@/components/staff/PanelRefusal";
import { ThemePreviewToolbar } from "@/components/staff/ThemePreviewToolbar";
import { loadThemeHomeProps } from "@/components/themes/home-data";
import { resolveThemeComponents } from "@/components/themes/resolve";

export const dynamic = "force-dynamic";

/**
 * #1925 — a theme's real homepage, rendered with this store's real data, colours and font, for a
 * store admin deciding whether to apply it. No iframe, so CSP `frame-ancestors 'none'` stands.
 */
export default async function ThemePreviewPage({
  params,
}: {
  params: Promise<{ themeKey: string }>;
}) {
  const auth = await requireVendorRole("ADMIN");
  if (!auth.ok) {
    if (auth.status === 401) redirect("/login");
    return (
      <PanelRefusal
        title="Store admins only"
        message="You're signed in, but your account doesn't have permission to preview storefront themes."
      />
    );
  }

  const { themeKey } = await params;
  const theme = getThemeManifest(themeKey);
  if (!theme) notFound();

  const profileRequest = fetchVendorProfile(auth.vendorId);
  const props = await loadThemeHomeProps(profileRequest);
  if (!props.profile) notFound();
  const { HomePage } = resolveThemeComponents(theme.key);

  return (
    <PageContainer width="wide" className="space-y-6">
      <ThemePreviewToolbar
        themeKey={theme.key}
        label={theme.label}
        isActive={props.profile.activeThemeKey === theme.key}
      />
      <div
        style={brandStyle(props.profile.primitives)}
        data-theme={theme.key}
        data-font={props.profile.fontPreset}
        className="space-y-8 rounded-2xl border border-black/10 bg-surface-muted/40 p-4"
      >
        <HomePage {...props} />
      </div>
    </PageContainer>
  );
}
