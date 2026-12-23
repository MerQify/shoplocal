/**
 * #1872 — the shop pages that show the Ending Soon panel. Decided in the browser from the pathname,
 * because one layout serves every storefront page.
 *
 * #1906 (owner decision, 22 Dec 2026) — **the home page only.** The tab and panel used to appear on
 * home, departments, search, products and bundles (#1872, 19 Dec). Every other page now renders no
 * tab and makes no `/api/promotions/widget` request. The Shop page (`/categories`) keeps its own
 * Ending Soon row and All deals (#1896), which are server-rendered and not governed by this file.
 */
export function isWidgetRoute(pathname: string | null): boolean {
  return pathname === "/";
}

/**
 * #1872 — the pages where the panel may open by itself, once per browser session. Since #1906 that is
 * the home page, the only page that shows it at all.
 */
export function isAutoExpandRoute(pathname: string | null): boolean {
  return pathname === "/";
}
