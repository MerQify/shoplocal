import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clampEndingSoonMaxDeals,
  ENDING_SOON_MAX_DEALS_ERROR,
  ENDING_SOON_MAX_DEALS_FIELD,
  initialEndingSoonSettingsState,
} from "@/lib/ending-soon-settings";

/**
 * #1896 R21, R22 — "Most Ending Soon deals shown": the read-side clamp, and `/staff/storefront`'s
 * action (ADMIN only, keyed on the ADMIN's own vendor, 1-20, and a refusal changes nothing).
 */

const requireVendorRole = vi.fn();
const setEndingSoonMaxDeals = vi.fn(async (_vendorId: string, _n: number) => 1);

vi.mock("@/lib/auth-rbac", () => ({ requireVendorRole: () => requireVendorRole() }));
vi.mock("@/lib/vendor-service", () => ({
  setEndingSoonMaxDeals: (vendorId: string, n: number) => setEndingSoonMaxDeals(vendorId, n),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { saveEndingSoonSettings } = await import("@/features/admin/ending-soon");

function form(value: string | null) {
  const data = new FormData();
  if (value !== null) data.set(ENDING_SOON_MAX_DEALS_FIELD, value);
  return data;
}

describe("clampEndingSoonMaxDeals (R21)", () => {
  it.each([
    [0, 1],
    [21, 20],
    [5.7, 5],
    [10, 10],
    [-3, 1],
    [Number.NaN, 10],
    [null, 10],
    [undefined, 10],
  ] as const)("%s reads as %s", (input, expected) => {
    expect(clampEndingSoonMaxDeals(input)).toBe(expected);
  });
});

describe("saveEndingSoonSettings (R22)", () => {
  beforeEach(() => {
    requireVendorRole.mockReset();
    setEndingSoonMaxDeals.mockClear();
  });

  it("refuses a non-ADMIN and writes nothing", async () => {
    requireVendorRole.mockResolvedValue({ ok: false, status: 403 });
    const state = await saveEndingSoonSettings(initialEndingSoonSettingsState, form("5"));
    expect(state).toEqual({ error: "You don't have permission to change this.", saved: false });
    expect(setEndingSoonMaxDeals).not.toHaveBeenCalled();
  });

  it.each(["0", "21", "abc", "2.5", "", null])(
    "refuses %j with the stated text and writes nothing",
    async (value) => {
      requireVendorRole.mockResolvedValue({ ok: true, vendorId: "vendor-a" });
      const state = await saveEndingSoonSettings(initialEndingSoonSettingsState, form(value));
      expect(state).toEqual({ error: ENDING_SOON_MAX_DEALS_ERROR, saved: false });
      expect(ENDING_SOON_MAX_DEALS_ERROR).toBe("Enter a whole number from 1 to 20.");
      expect(setEndingSoonMaxDeals).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["12", 12],
    ["1", 1],
    ["20", 20],
  ])("saves %s for the ADMIN's own vendor", async (value, expected) => {
    requireVendorRole.mockResolvedValue({ ok: true, vendorId: "vendor-a" });
    const state = await saveEndingSoonSettings(initialEndingSoonSettingsState, form(value));
    expect(state).toEqual({ error: null, saved: true });
    expect(setEndingSoonMaxDeals).toHaveBeenCalledWith("vendor-a", expected);
  });

  it("reports a store with no settings record", async () => {
    requireVendorRole.mockResolvedValue({ ok: true, vendorId: "vendor-a" });
    setEndingSoonMaxDeals.mockResolvedValueOnce(0);
    const state = await saveEndingSoonSettings(initialEndingSoonSettingsState, form("5"));
    expect(state.saved).toBe(false);
    expect(state.error).toBe("This store has no settings record yet.");
  });
});
