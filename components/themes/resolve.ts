import type { ComponentProps, ComponentType } from "react";
import { resolveActiveThemeKey } from "@/lib/themes/registry";
import type { StorefrontThemeKey } from "@/lib/themes/types";
import type { ThemeHomePageProps } from "./home-data";
import * as classicGrocery from "./classic-grocery";
import * as modernGrocery from "./modern-grocery";
import * as restaurant from "./restaurant";

type HeaderProps = ComponentProps<typeof classicGrocery.Header>;
type FooterProps = ComponentProps<typeof classicGrocery.Footer>;

/**
 * #1925 — the three surfaces a theme changes. Async server components are typed by their props
 * and an element-or-promise return, which is how React 19 renders them.
 */
interface ThemeSlots {
  HomePage: (props: ThemeHomePageProps) => React.ReactNode | Promise<React.ReactNode>;
  Header: (props: HeaderProps) => React.ReactNode | Promise<React.ReactNode>;
  Footer: ComponentType<FooterProps>;
}

export interface ResolvedThemeComponents extends ThemeSlots {
  key: StorefrontThemeKey;
}

const THEME_COMPONENTS: Record<StorefrontThemeKey, ThemeSlots> = {
  "classic-grocery": classicGrocery,
  "modern-grocery": modernGrocery,
  restaurant,
};

/**
 * Resolves the storefront surfaces for a stored theme key, falling back to `classic-grocery`
 * for an unknown key.
 */
export function resolveThemeComponents(
  activeThemeKey: string | null | undefined,
): ResolvedThemeComponents {
  const key = resolveActiveThemeKey(activeThemeKey);
  const { HomePage, Header, Footer } = THEME_COMPONENTS[key];
  return { key, HomePage, Header, Footer };
}
