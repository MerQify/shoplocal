"use client";

import { startTransition, useActionState, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { brandStyle } from "@/lib/vendor-theme";
import type { BrandPrimitives } from "@/lib/repositories/vendor";
import {
  FONT_PRESETS,
  HERO_STYLES,
  type ThemeIndustry,
  type ThemeManifest,
  type VendorThemeSettings,
} from "@/lib/themes/types";
import {
  FONT_PRESET_OPTIONS,
  HERO_STYLE_OPTIONS,
  SECTION_TOGGLE_FIELDS,
  initialThemeSettingsState,
} from "@/lib/themes/form";
import { applyStorefrontThemeLayout, updateThemeSettings } from "@/features/admin/themes";

const INDUSTRY_FILTERS: ReadonlyArray<{ value: "ALL" | ThemeIndustry; label: string }> = [
  { value: "ALL", label: "All themes" },
  { value: "GROCERY", label: "Grocery" },
  { value: "RESTAURANT", label: "Restaurant" },
];

export function ThemeGalleryClient({
  themes,
  initialSettings,
  primitives,
  storeName,
}: {
  themes: readonly ThemeManifest[];
  initialSettings: VendorThemeSettings;
  primitives: BrandPrimitives;
  storeName: string;
}) {
  const router = useRouter();
  const [industryFilter, setIndustryFilter] = useState<"ALL" | ThemeIndustry>("ALL");
  const [applyingKey, setApplyingKey] = useState<string | null>(null);
  const [applyMessage, setApplyMessage] = useState<{ type: "ok" | "err"; text: string } | null>(
    null,
  );
  const [isApplying, startApplyTransition] = useTransition();

  const [formState, formAction, isSaving] = useActionState(
    updateThemeSettings,
    initialThemeSettingsState,
  );

  // #1952 — submit through onSubmit, not `action=`: React 19 resets a `<form action={fn}>` once
  // the action settles, which put both controlled dropdowns back on their pre-save option.
  function handleSaveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }

  const [fontPreset, setFontPreset] = useState(initialSettings.fontPreset);
  const [heroStyle, setHeroStyle] = useState(initialSettings.heroStyle);

  // #1925 R15 — the form shows only the settings the ACTIVE theme reads.
  const activeTheme = themes.find((theme) => theme.key === initialSettings.activeThemeKey);
  const reads = new Set(activeTheme?.settings ?? ["fontPreset"]);
  const sectionFields = SECTION_TOGGLE_FIELDS.filter((field) => reads.has(field.name));

  const visibleThemes =
    industryFilter === "ALL" ? themes : themes.filter((theme) => theme.industry === industryFilter);

  function handleApplyTheme(themeKey: string, label: string) {
    setApplyMessage(null);
    setApplyingKey(themeKey);
    startApplyTransition(async () => {
      const result = await applyStorefrontThemeLayout(themeKey);
      setApplyingKey(null);
      if (result.ok) {
        setApplyMessage({
          type: "ok",
          text: `${label} is now your active storefront theme.`,
        });
        router.refresh();
      } else {
        setApplyMessage({
          type: "err",
          text: result.error ?? "Could not apply theme.",
        });
      }
    });
  }

  return (
    <div className="space-y-10">
      {/* Theme Gallery */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-black">Available Themes</h2>
            <p className="text-sm text-black/60">
              Switch layouts whenever you like. Products, categories, prices, promotions, and orders
              are always preserved.
            </p>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter themes by industry">
            {INDUSTRY_FILTERS.map((filter) => {
              const active = industryFilter === filter.value;
              return (
                <button
                  key={filter.value}
                  type="button"
                  onClick={() => setIndustryFilter(filter.value)}
                  className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                    active
                      ? "bg-primary text-white"
                      : "border border-black/15 bg-white text-black/80 hover:bg-surface-muted"
                  }`}
                >
                  {filter.label}
                </button>
              );
            })}
          </div>
        </div>

        {applyMessage && (
          <div
            role="status"
            className={`rounded-xl border px-4 py-3 text-sm ${
              applyMessage.type === "ok"
                ? "border-action/30 bg-action-tint text-primary"
                : "border-danger/30 bg-danger-tint text-danger"
            }`}
          >
            {applyMessage.text}
          </div>
        )}

        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {visibleThemes.map((theme) => {
            const isActive = initialSettings.activeThemeKey === theme.key;
            const isComingSoon = theme.status === "COMING_SOON";
            return (
              <article
                key={theme.key}
                className={`flex flex-col overflow-hidden rounded-2xl border bg-white ${
                  isActive ? "border-action ring-2 ring-action/20" : "border-black/10"
                }`}
              >
                {/* Theme visual thumbnail styled with merchant's own brand tokens */}
                <div
                  style={brandStyle(primitives)}
                  data-font={theme.defaultFontPreset}
                  className="relative border-b border-black/10 bg-surface-muted p-4"
                >
                  <div className="overflow-hidden rounded-xl border border-black/10 bg-white shadow-sm">
                    <div className="flex items-center justify-between bg-primary px-3 py-2 text-white">
                      <span className="truncate text-[11px] font-semibold">{storeName}</span>
                      <span className="h-2 w-8 rounded-full bg-white/40" />
                    </div>
                    <div className="space-y-2 p-3">
                      <div
                        className={`rounded-lg bg-action-tint ${
                          theme.key === "restaurant" ? "h-6" : "h-12"
                        }`}
                      />
                      <div
                        className={`grid gap-1.5 ${
                          theme.key === "restaurant" ? "grid-cols-1" : "grid-cols-3"
                        }`}
                      >
                        <div className="h-6 rounded bg-black/5" />
                        {theme.key !== "restaurant" && (
                          <>
                            <div className="h-6 rounded bg-black/5" />
                            <div className="h-6 rounded bg-black/5" />
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-primary">
                      {theme.industry}
                    </span>
                    {isActive ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-action px-2.5 py-0.5 text-[11px] font-semibold text-white">
                        <Icon name="check" size="xs" />
                        Active
                      </span>
                    ) : isComingSoon ? (
                      <span className="rounded-full bg-black/10 px-2.5 py-0.5 text-[11px] font-semibold text-black/70">
                        Coming soon
                      </span>
                    ) : (
                      <span className="rounded-full bg-accent-tint px-2.5 py-0.5 text-[11px] font-semibold text-accent">
                        Available
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-lg font-bold text-black">{theme.label}</h3>
                  <p className="mt-1 text-sm text-black/65">{theme.description}</p>
                  <ul className="mt-3 space-y-1.5 text-xs text-black/70">
                    {theme.highlights.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Icon name="check" size="xs" className="mt-0.5 shrink-0 text-action" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-5 flex flex-wrap gap-2 pt-2">
                    <Link
                      href={`/staff/themes/preview/${theme.key}`}
                      className="inline-flex min-h-tap flex-1 items-center justify-center gap-1.5 rounded-xl border border-black/15 bg-white px-3 py-2 text-sm font-semibold text-black hover:bg-surface-muted lg:min-h-0"
                    >
                      <Icon name="eye" size="sm" />
                      Preview
                    </Link>
                    {!isActive && (
                      <button
                        type="button"
                        disabled={isComingSoon || isApplying}
                        onClick={() => handleApplyTheme(theme.key, theme.label)}
                        className={`inline-flex min-h-tap flex-1 items-center justify-center rounded-xl px-3 py-2 text-sm font-semibold lg:min-h-0 ${
                          isComingSoon
                            ? "cursor-not-allowed bg-black/10 text-black/45"
                            : "bg-action text-white hover:bg-action-hover disabled:opacity-60"
                        }`}
                      >
                        {applyingKey === theme.key
                          ? "Applying…"
                          : isComingSoon
                            ? "Coming soon"
                            : "Apply theme"}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Active Theme Customisation */}
      <section className="rounded-2xl border border-black/10 bg-white p-6">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-black">
              Customise {activeTheme?.label ?? "your theme"}
            </h2>
            <p className="text-sm text-black/60">
              Only the settings this theme uses are shown. Manage brand colours, logo and mark on{" "}
              <Link href="/staff/storefront" className="font-semibold text-action underline">
                Storefront Branding
              </Link>
              .
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveSettings} className="space-y-6">
          <input type="hidden" name="activeThemeKey" value={initialSettings.activeThemeKey} />

          {/* Live style preview bar */}
          <div
            style={brandStyle(primitives)}
            data-font={fontPreset}
            className="rounded-2xl border border-black/10 bg-surface-muted p-4"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-primary-muted">
              Font preview ({FONT_PRESET_OPTIONS[fontPreset].label})
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-4 rounded-xl bg-white p-4">
              <div>
                <h3 className="text-xl font-semibold text-primary">{storeName}</h3>
                <p className="text-sm text-primary-muted">
                  The quick brown fox jumps over the lazy dog.
                </p>
              </div>
              <span className="rounded-xl bg-action px-4 py-2 text-sm font-semibold text-white">
                Add to basket
              </span>
            </div>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-black">Font preset</span>
              <select
                name="fontPreset"
                value={fontPreset}
                onChange={(e) => setFontPreset(e.target.value as typeof fontPreset)}
                className="h-10 w-full rounded-xl border border-black/15 bg-surface-muted px-3 text-sm text-black"
              >
                {FONT_PRESETS.map((preset) => (
                  <option key={preset} value={preset}>
                    {FONT_PRESET_OPTIONS[preset].label}
                  </option>
                ))}
              </select>
              <p className="text-xs text-black/60">{FONT_PRESET_OPTIONS[fontPreset].description}</p>
            </label>

            {reads.has("heroStyle") && (
              <label className="block space-y-1.5">
                <span className="text-sm font-semibold text-black">Hero style</span>
                <select
                  name="heroStyle"
                  value={heroStyle}
                  onChange={(e) => setHeroStyle(e.target.value as typeof heroStyle)}
                  className="h-10 w-full rounded-xl border border-black/15 bg-surface-muted px-3 text-sm text-black"
                >
                  {HERO_STYLES.map((style) => (
                    <option key={style} value={style}>
                      {HERO_STYLE_OPTIONS[style].label}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-black/60">{HERO_STYLE_OPTIONS[heroStyle].description}</p>
              </label>
            )}
          </div>

          {sectionFields.length > 0 && (
            <fieldset className="space-y-3">
              <legend className="text-sm font-semibold text-black">Homepage sections</legend>
              <div className="grid gap-3 md:grid-cols-2">
                {sectionFields.map((field) => {
                  const inputId = `theme-section-${field.name}`;
                  return (
                    <div
                      key={field.name}
                      className="flex items-start gap-3 rounded-xl border border-black/10 bg-surface-muted/50 p-3.5"
                    >
                      <input
                        id={inputId}
                        type="checkbox"
                        name={field.name}
                        defaultChecked={initialSettings[field.name]}
                        className="mt-1 h-4 w-4 accent-action"
                      />
                      <label htmlFor={inputId} className="cursor-pointer">
                        <span className="block text-sm font-semibold text-black">
                          {field.label}
                        </span>
                        <span className="block text-xs text-black/60">{field.description}</span>
                      </label>
                    </div>
                  );
                })}
              </div>
            </fieldset>
          )}

          {formState.error && (
            <div
              role="alert"
              className="rounded-xl border border-danger/30 bg-danger-tint px-4 py-3 text-sm text-danger"
            >
              {formState.error}
            </div>
          )}
          {formState.saved && formState.message && (
            <div
              role="status"
              className="rounded-xl border border-action/30 bg-action-tint px-4 py-3 text-sm text-primary"
            >
              {formState.message}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-xl bg-action px-5 py-2.5 text-sm font-semibold text-white hover:bg-action-hover disabled:opacity-60"
            >
              {isSaving ? "Saving…" : "Save theme settings"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
