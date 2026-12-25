import { Header } from "@/components/layout/Header";
import { getCategoryRepository } from "@/lib/categories-service";
import { RestaurantMenuNav } from "./RestaurantMenuNav";

/**
 * `restaurant` header slot — reuses the canonical `Header` for full compatibility with auth,
 * fulfilment selection (delivery / Click & Collect), postcode checking, search, and the basket
 * drawer, followed by the bar of menu-section links (#1925).
 */
export async function RestaurantHeader({
  isPortal = false,
  isLanding = false,
}: {
  isPortal?: boolean;
  isLanding?: boolean;
} = {}) {
  const categories = isPortal
    ? []
    : await getCategoryRepository()
        .listTopLevel()
        .catch(() => []);

  return (
    <>
      <Header isPortal={isPortal} isLanding={isLanding} />
      {!isPortal && <RestaurantMenuNav categories={categories} />}
    </>
  );
}
