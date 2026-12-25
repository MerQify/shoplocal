import type { VendorProfile } from "@/lib/repositories/vendor";

/**
 * #1925 — shopper-facing claims shared by the non-classic themes. Each one is derived from the
 * vendor's own profile and is absent when its field or flag is unset, never platform filler
 * (#239, `docs/developer-portal/app-conventions.md` "User-facing copy").
 */

type DietaryFlags = Pick<
  VendorProfile,
  | "showHalalLabel"
  | "showHmcCertification"
  | "showVegetarianLabel"
  | "showOrganicLabel"
  | "showGlutenFreeLabel"
  | "showFreshLabel"
>;

/** The labels this vendor has switched on. Certification is claimed only with both flags (#1658). */
export function dietaryBadgeLabels(profile: DietaryFlags): string[] {
  const labels: string[] = [];
  if (profile.showHalalLabel && profile.showHmcCertification) labels.push("HMC certified halal");
  else if (profile.showHalalLabel) labels.push("Halal options");
  if (profile.showVegetarianLabel) labels.push("Vegetarian");
  if (profile.showOrganicLabel) labels.push("Organic");
  if (profile.showGlutenFreeLabel) labels.push("Gluten free");
  if (profile.showFreshLabel) labels.push("Fresh");
  return labels;
}

/** "Delivery across X", with collection when offered; null when the vendor has no locality. */
export function deliveryLine(
  profile: Pick<VendorProfile, "localityName" | "offerCollection"> | null,
): string | null {
  const locality = profile?.localityName?.trim();
  if (!locality) return null;
  return profile?.offerCollection
    ? `Delivery across ${locality} or pick up in-store`
    : `Delivery across ${locality}`;
}
