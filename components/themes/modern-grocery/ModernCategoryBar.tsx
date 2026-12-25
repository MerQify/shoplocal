import Link from "next/link";
import type { CategorySummary } from "@/lib/repositories/categories";

/**
 * #1925 — the `modern-grocery` bar of category links under the header.
 *
 * Scrolls with the page rather than sticking: the header already pins its logo row and phone
 * search row (`#960` cut that pinned height deliberately), and a second `top-0` sticky bar would
 * slide under it. Keeps the 44px phone tap floor (`min-h-tap lg:min-h-0`).
 */
export function ModernCategoryBar({
  categories,
}: {
  categories: readonly Pick<CategorySummary, "id" | "name" | "slug">[];
}) {
  if (categories.length === 0) return null;

  return (
    <nav
      aria-label="Browse categories"
      data-tap-surface="subcategories"
      data-theme-nav="category-bar"
      className="border-b border-black/10 bg-white"
    >
      <div className="mx-auto flex max-w-7xl items-center gap-2 overflow-x-auto px-4 py-2 no-scrollbar">
        <Link
          href="/categories"
          prefetch={false}
          className="inline-flex min-h-tap shrink-0 items-center rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-action lg:min-h-0"
        >
          All categories
        </Link>
        {categories.map((category) => (
          <Link
            key={category.id}
            href={`/categories/${category.slug}`}
            prefetch={false}
            className="inline-flex min-h-tap shrink-0 items-center rounded-full border border-black/10 bg-surface-muted px-4 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-action/40 hover:bg-action-tint lg:min-h-0"
          >
            {category.name}
          </Link>
        ))}
      </div>
    </nav>
  );
}
