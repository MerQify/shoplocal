import { Header } from "@/components/layout/Header";
import { getCategoryRepository } from "@/lib/categories-service";
import { ModernCategoryBar } from "./ModernCategoryBar";

/**
 * `modern-grocery` header slot — reuses the canonical `Header` for full compatibility with auth,
 * session streaming, search, postcode delivery eligibility, and the cart drawer, then adds a
 * the bar of category links beneath it (#1925).
 */
export async function ModernHeader({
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
      {!isPortal && <ModernCategoryBar categories={categories} />}
    </>
  );
}
