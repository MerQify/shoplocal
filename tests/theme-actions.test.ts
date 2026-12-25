import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * #1925 R14/R15 — the two theme Server Actions write only theme columns, only through
 * `updateVendorStorefrontConfig`, and never on a refusal or an unknown value.
 */
const { requireVendorRoleMock, updateMock } = vi.hoisted(() => ({
  requireVendorRoleMock: vi.fn(),
  updateMock: vi.fn(),
}));
vi.mock("@/lib/auth-rbac", () => ({ requireVendorRole: requireVendorRoleMock }));
vi.mock("@/lib/vendor-service", () => ({ updateVendorStorefrontConfig: updateMock }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

import { applyStorefrontThemeLayout, updateThemeSettings } from "@/features/admin/themes";
import { initialThemeSettingsState } from "@/lib/themes/form";
import { THEME_REGISTRY } from "@/lib/themes/registry";

const THEME_COLUMNS = new Set([
  "fontPreset",
  "heroStyle",
  "showPromoStrip",
  "showDietaryBadges",
  "showTrustStrip",
]);

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const FULL_FORM = {
  fontPreset: "INTER",
  heroStyle: "COMPACT_BANNER",
  showPromoStrip: "on",
  showDietaryBadges: "on",
  showTrustStrip: "on",
};

describe("theme actions (#1925)", () => {
  beforeEach(() => {
    requireVendorRoleMock.mockReset();
    updateMock.mockReset();
    requireVendorRoleMock.mockResolvedValue({ ok: true, vendorId: "vendor-1" });
  });

  it.each([401, 403] as const)(
    "refuses without writing when the role check fails (%s)",
    async (status) => {
      requireVendorRoleMock.mockResolvedValue({ ok: false, status });
      expect((await applyStorefrontThemeLayout("restaurant")).ok).toBe(false);
      const saved = await updateThemeSettings(
        initialThemeSettingsState,
        form({ activeThemeKey: "modern-grocery", ...FULL_FORM }),
      );
      expect(saved.saved).toBe(false);
      expect(saved.error).toBeTruthy();
      expect(updateMock).not.toHaveBeenCalled();
      expect(requireVendorRoleMock).toHaveBeenCalledWith("ADMIN");
    },
  );

  it("refuses an unknown theme key without writing", async () => {
    expect((await applyStorefrontThemeLayout("not-a-theme")).ok).toBe(false);
    expect((await applyStorefrontThemeLayout("__proto__")).ok).toBe(false);
    const saved = await updateThemeSettings(
      initialThemeSettingsState,
      form({ activeThemeKey: "not-a-theme", ...FULL_FORM }),
    );
    expect(saved.saved).toBe(false);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("refuses an unknown font preset or hero style without writing", async () => {
    for (const bad of [{ fontPreset: "COMIC_SANS" }, { heroStyle: "GIANT" }]) {
      const saved = await updateThemeSettings(
        initialThemeSettingsState,
        form({ activeThemeKey: "modern-grocery", ...FULL_FORM, ...bad }),
      );
      expect(saved.saved).toBe(false);
    }
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("apply writes exactly the theme choice", async () => {
    expect(await applyStorefrontThemeLayout("restaurant")).toEqual({ ok: true, error: null });
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(updateMock).toHaveBeenCalledWith("vendor-1", { activeThemeKey: "restaurant" });
  });

  it.each(Object.values(THEME_REGISTRY).map((t) => [t.key, t.settings] as const))(
    "settings for %s write only that theme's settings",
    async (key, settings) => {
      const saved = await updateThemeSettings(
        initialThemeSettingsState,
        form({ activeThemeKey: key, ...FULL_FORM }),
      );
      expect(saved.saved).toBe(true);
      const [vendorId, payload] = updateMock.mock.calls[0] as [string, Record<string, unknown>];
      expect(vendorId).toBe("vendor-1");
      expect(Object.keys(payload).sort()).toEqual([...settings].sort());
      for (const column of Object.keys(payload)) expect(THEME_COLUMNS.has(column)).toBe(true);
    },
  );

  it("an unticked section toggle saves as off", async () => {
    await updateThemeSettings(
      initialThemeSettingsState,
      form({ activeThemeKey: "restaurant", fontPreset: "DM_SANS", showTrustStrip: "on" }),
    );
    expect(updateMock).toHaveBeenCalledWith("vendor-1", {
      fontPreset: "DM_SANS",
      showPromoStrip: false,
      showDietaryBadges: false,
      showTrustStrip: true,
    });
  });
});
