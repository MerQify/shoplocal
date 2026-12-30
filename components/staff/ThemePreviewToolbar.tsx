"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { applyStorefrontThemeLayout } from "@/features/admin/themes";

/**
 * #1925 — the bar above a theme preview: Back, Apply (unless the theme is already active) and
 * the two things the preview does not show. The preview below it is the theme's real homepage,
 * so there is no desktop/mobile toggle: the layout follows the SCREEN width, which a narrowed box
 * cannot fake. Opening the same link on a phone shows the phone layout.
 */
export function ThemePreviewToolbar({
  themeKey,
  label,
  isActive,
}: {
  themeKey: string;
  label: string;
  isActive: boolean;
}) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [isApplying, startApplyTransition] = useTransition();

  function handleApply() {
    setMessage(null);
    startApplyTransition(async () => {
      const result = await applyStorefrontThemeLayout(themeKey);
      if (result.ok) {
        setMessage(`${label} is now your storefront theme.`);
        router.refresh();
      } else {
        setMessage(result.error ?? "Could not apply the theme.");
      }
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/15 bg-white px-4 py-3 shadow-sm">
        <div className="flex items-center gap-3">
          <Link
            href="/staff/themes"
            className="inline-flex min-h-tap items-center gap-1 rounded-lg border border-black/15 px-3 py-1.5 text-sm font-medium text-black hover:bg-surface-muted lg:min-h-0"
          >
            <Icon name="arrow-left" size="sm" />
            Back
          </Link>
          <div>
            <p className="text-sm font-bold text-black">Preview: {label}</p>
            <p className="text-xs text-black/60">
              Your store&rsquo;s real homepage in this theme. Shoppers are not affected.
            </p>
          </div>
        </div>

        {isActive ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-action px-3 py-1 text-xs font-semibold text-white">
            <Icon name="check" size="xs" />
            Active
          </span>
        ) : (
          <button
            type="button"
            disabled={isApplying}
            onClick={handleApply}
            className="min-h-tap rounded-xl bg-action px-4 py-2 text-sm font-semibold text-white hover:bg-action-hover disabled:opacity-60 lg:min-h-0"
          >
            {isApplying ? "Applying…" : "Apply theme"}
          </button>
        )}
      </div>

      <p className="text-xs text-black/60" data-preview-note="">
        The header and footer are not shown here. To see the phone layout, open this same link on
        your phone while signed in.
      </p>

      {message && (
        <div
          role="status"
          className="rounded-xl border border-action/30 bg-action-tint px-4 py-3 text-sm text-primary"
        >
          {message}
        </div>
      )}
    </div>
  );
}
