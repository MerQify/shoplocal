/**
 * #1872 — the shop pages that show the offers widget: home, departments, search, products and
 * bundles (owner decision, 19 Dec 2026). Basket, checkout, account, sign-in, help and legal pages
 * never do. Decided in the browser from the pathname, because one layout serves both kinds of page.
 */
export function isWidgetRoute(pathname: string | null): boolean {
  if (!pathname) return false;
  return (
    pathname === "/" ||
    pathname === "/categories" ||
    pathname.startsWith("/categories/") ||
    pathname === "/search" ||
    (pathname.startsWith("/products/") && pathname.length > "/products/".length) ||
    pathname === "/bundles" ||
    pathname.startsWith("/bundles/")
  );
}
