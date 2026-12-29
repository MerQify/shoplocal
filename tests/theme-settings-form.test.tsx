// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ThemeSettingsFormState } from "@/lib/themes/form";
import type { BrandPrimitives } from "@/lib/repositories/vendor";
import type { VendorThemeSettings } from "@/lib/themes/types";

const updateThemeSettings =
  vi.fn<(prev: ThemeSettingsFormState, form: FormData) => Promise<ThemeSettingsFormState>>();
vi.mock("@/features/admin/themes", () => ({
  updateThemeSettings,
  applyStorefrontThemeLayout: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const { ThemeGalleryClient } = await import("@/components/staff/ThemeGalleryClient");
const { ALL_THEMES } = await import("@/lib/themes/registry");

afterEach(() => {
  cleanup();
  updateThemeSettings.mockReset();
});

/**
 * #1952 — a `<form action={fn}>` is reset by React 19 once the action settles, which put both
 * controlled dropdowns back on their pre-save option. The form now submits through `onSubmit`, so
 * it keeps what the admin chose, after a save and after a failed one. The starting values are not
 * the first option in either list, so a reset to the initial value OR the first option fails.
 */

const SAVED: ThemeSettingsFormState = {
  error: null,
  saved: true,
  message: "Theme settings saved.",
};
const FAILED: ThemeSettingsFormState = { error: "Could not save.", saved: false, message: null };

const PRIMITIVES: BrandPrimitives = {
  "green-dark": "#000000",
  green: "#111111",
  orange: "#222222",
  red: "#333333",
  cream: "#444444",
  "green-tint": "#555555",
  "orange-tint": "#666666",
  "red-tint": "#777777",
};

const INITIAL: VendorThemeSettings = {
  activeThemeKey: "modern-grocery",
  fontPreset: "DM_SANS",
  heroStyle: "FULL_BLEED",
  showPromoStrip: true,
  showDietaryBadges: true,
  showTrustStrip: true,
};

function renderForm() {
  render(
    <ThemeGalleryClient
      themes={ALL_THEMES}
      initialSettings={INITIAL}
      primitives={PRIMITIVES}
      storeName="Test Store"
    />,
  );
  const font = document.querySelector('select[name="fontPreset"]') as unknown as HTMLSelectElement;
  const hero = document.querySelector('select[name="heroStyle"]') as unknown as HTMLSelectElement;
  const trust = document.querySelector(
    'input[name="showTrustStrip"]',
  ) as unknown as HTMLInputElement;
  const badges = document.querySelector(
    'input[name="showDietaryBadges"]',
  ) as unknown as HTMLInputElement;
  const submit = screen.getByRole("button", { name: /save theme settings/i });
  return { font, hero, trust, badges, submit };
}

function editAndSubmit(els: ReturnType<typeof renderForm>) {
  fireEvent.change(els.font, { target: { value: "INTER" } });
  fireEvent.change(els.hero, { target: { value: "COMPACT_BANNER" } });
  fireEvent.click(els.trust);
  fireEvent.click(els.submit);
}

describe("ThemeGalleryClient settings form (#1952)", () => {
  it("shows the saved values after a successful save, with no reset", async () => {
    updateThemeSettings.mockResolvedValue(SAVED);
    const els = renderForm();
    expect(els.font.value).toBe("DM_SANS");
    expect(els.hero.value).toBe("FULL_BLEED");

    editAndSubmit(els);
    await screen.findByText("Theme settings saved.");

    expect(els.font.value).toBe("INTER");
    expect(els.hero.value).toBe("COMPACT_BANNER");
    expect(els.trust.checked).toBe(false);
    expect(els.badges.checked).toBe(true);
  });

  it("posts the same fields as before", async () => {
    updateThemeSettings.mockResolvedValue(SAVED);
    editAndSubmit(renderForm());
    await screen.findByText("Theme settings saved.");

    expect(updateThemeSettings).toHaveBeenCalledTimes(1);
    const form = updateThemeSettings.mock.calls[0][1];
    expect(form.get("activeThemeKey")).toBe("modern-grocery");
    expect(form.get("fontPreset")).toBe("INTER");
    expect(form.get("heroStyle")).toBe("COMPACT_BANNER");
    expect(form.get("showTrustStrip")).toBeNull();
    expect(form.get("showDietaryBadges")).toBe("on");
    expect(form.get("showPromoStrip")).toBe("on");
  });

  it("keeps the admin's edits after a failed save", async () => {
    updateThemeSettings.mockResolvedValue(FAILED);
    const els = renderForm();

    editAndSubmit(els);
    expect((await screen.findByRole("alert")).textContent).toContain("Could not save.");

    expect(els.font.value).toBe("INTER");
    expect(els.hero.value).toBe("COMPACT_BANNER");
    expect(els.trust.checked).toBe(false);
  });

  it("shows Saving… on a disabled button while the save is pending", async () => {
    let resolve!: (state: ThemeSettingsFormState) => void;
    updateThemeSettings.mockReturnValue(
      new Promise<ThemeSettingsFormState>((r) => {
        resolve = r;
      }),
    );
    const els = renderForm();

    editAndSubmit(els);
    await waitFor(() => expect(els.submit.textContent).toBe("Saving…"));
    expect((els.submit as HTMLButtonElement).disabled).toBe(true);

    resolve(SAVED);
    await screen.findByText("Theme settings saved.");
    expect(els.submit.textContent).toBe("Save theme settings");
  });
});
