/**
 * #1872 — the shop pages that show the Ending Soon panel: home, departments, search, products and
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

/**
 * #1872 (owner decision, 20 Dec 2026) — the pages where the widget may open by itself: home,
 * departments and search. Product and bundle pages show only the tab, so the panel never covers a
 * page's add-to-basket control unasked; the session's one automatic opening waits for the next of
 * these pages instead.
 */
export function isAutoExpandRoute(pathname: string | null): boolean {
  if (!pathname) return false;
  // #1896 R13 — not `/categories` itself: its Ending Soon row already shows the same deals. A
  // department page (`/categories/<slug>`) still opens it.
  return pathname === "/" || pathname.startsWith("/categories/") || pathname === "/search";
}
