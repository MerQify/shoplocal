import { describe, expect, it } from "vitest";
import {
  NEON_COMPUTE_USD_PER_CU_HOUR,
  dayFigureBetween,
  flagsFor,
  neonUsagePushSchema,
  summariseProject,
  summariseUsage,
  type NeonUsageSnapshot,
} from "@/lib/neon-usage";

/** #1975 R11, R12 — the daily figures and flags behind Platform admin → Costs' Neon section. */

const PERIOD = new Date("2027-01-01T00:00:00Z");
const H = 3_600_000;

function snap(
  at: string,
  cuSeconds: number,
  activeSeconds: number,
  extra: Partial<NeonUsageSnapshot> = {},
): NeonUsageSnapshot {
  return {
    snapshotAt: new Date(at),
    name: "Shoplocal Production",
    projectId: "young-glitter-1",
    periodStart: PERIOD,
    computeCuSeconds: cuSeconds,
    activeSeconds,
    endpointCount: 1,
    minCuMilli: 250,
    maxCuMilli: 2000,
    suspendTimeoutSeconds: 300,
    ...extra,
  };
}

describe("day figures (R11)", () => {
  it("a normal pair 24 hours apart: the difference, as CU-hours, hours awake and dollars", () => {
    const f = dayFigureBetween(
      snap("2027-01-10T08:00:00Z", 10_000, 40_000),
      snap("2027-01-11T08:00:00Z", 13_600, 54_400),
    );
    expect(f.cuHours).toBeCloseTo(1, 6);
    expect(f.awakeHours).toBeCloseTo(4, 6);
    expect(f.usd).toBe(Math.round(NEON_COMPUTE_USD_PER_CU_HOUR * 100) / 100);
  });

  it("scales a pair that isn't exactly 24 hours apart to 24 hours", () => {
    const f = dayFigureBetween(
      snap("2027-01-10T08:00:00Z", 0, 0),
      snap("2027-01-11T20:00:00Z", 5_400, 0),
    );
    expect(f.cuHours).toBeCloseTo(1, 6); // 1.5 CU-h in 36 h
  });

  it("across a billing-period reset, reads the later snapshot alone, scaled by the time since its period began", () => {
    const december = snap("2026-12-31T08:00:00Z", 900_000, 2_000_000, {
      periodStart: new Date("2026-12-01T00:00:00Z"),
    });
    const january = snap("2027-01-03T00:00:00Z", 7_200, 20_000);
    const f = dayFigureBetween(december, january);
    expect(f.cuHours).toBeCloseTo(1, 6); // 2 CU-h over 48 h since 1 Jan
  });

  it("one snapshot is 'not enough data' (null), never zero", () => {
    const p = summariseProject([snap("2027-01-02T08:00:00Z", 3_600, 3_600)]);
    expect(p.lastDay).toBeNull();
    expect(p.sevenDayAverage).toBeNull();
    expect(p.daily).toEqual([]);
  });

  it("pairs the latest snapshot with the newest one at least 20 hours older, not a closer one", () => {
    const p = summariseProject([
      snap("2027-01-10T08:00:00Z", 0, 0),
      snap("2027-01-11T02:00:00Z", 999_999, 0), // only 6 h before the latest: not a partner
      snap("2027-01-11T08:00:00Z", 3_600, 0),
    ]);
    expect(p.lastDay?.cuHours).toBeCloseTo(1, 6);
  });

  it("month to date is the latest totals, and the projection scales them to the month's length", () => {
    const p = summariseProject([snap("2027-01-11T00:00:00Z", 36_000, 0)]); // 10 CU-h in 10 days
    expect(p.monthToDate.cuHours).toBeCloseTo(10, 6);
    expect(p.projectedMonth.cuHours).toBeCloseTo(31, 6);
  });

  it("the 7-day average and the 14-day list come from consecutive day pairs", () => {
    const days = Array.from({ length: 10 }, (_, i) =>
      snap(`2027-01-${String(i + 1).padStart(2, "0")}T08:00:00Z`, (i + 1) * 3_600, 0),
    );
    const p = summariseProject(days);
    expect(p.sevenDayAverage?.cuHours).toBeCloseTo(1, 6);
    expect(p.daily.map((d) => d.date)).toEqual(
      ["02", "03", "04", "05", "06", "07", "08", "09", "10"].map((d) => `2027-01-${d}`),
    );
  });

  it("rounds dollars to cents", () => {
    const f = dayFigureBetween(
      snap("2027-01-10T08:00:00Z", 0, 0),
      snap("2027-01-11T08:00:00Z", 12_345, 0),
    );
    expect(Number.isInteger(f.usd * 100)).toBe(true);
  });
});

describe("flags (R12)", () => {
  const quiet = { cuHours: 1, awakeHours: 4, usd: 0.1 };

  it("AWAKE alone: more than 6 hours awake in the last day", () => {
    expect(flagsFor({ ...quiet, awakeHours: 7 }, quiet, 2000)).toEqual(["AWAKE"]);
  });

  it("MAX_CU alone: an endpoint may scale above 2 CU", () => {
    expect(flagsFor(quiet, quiet, 8000)).toEqual(["MAX_CU"]);
  });

  it("RISING alone: over 50% and over $0.05 above the 7-day average", () => {
    expect(flagsFor({ ...quiet, usd: 0.3 }, quiet, 2000)).toEqual(["RISING"]);
  });

  it("no flags exactly at the thresholds (6 h, 2 CU, +50%)", () => {
    expect(flagsFor({ ...quiet, awakeHours: 6, usd: 0.15 }, quiet, 2000)).toEqual([]);
  });

  it("RISING needs more than 5 cents of difference, so tiny projects don't flag on noise", () => {
    expect(flagsFor({ ...quiet, usd: 0.04 }, { ...quiet, usd: 0.01 }, 2000)).toEqual([]);
  });

  it("no AWAKE or RISING without a last day", () => {
    expect(flagsFor(null, null, 2000)).toEqual([]);
  });
});

describe("the whole report", () => {
  it("sorts projects by month-to-date cost, totals them, and reports staleness after 36 hours", () => {
    const a = snap("2027-01-02T08:00:00Z", 3_600, 0, { projectId: "a", name: "A" });
    const b = snap("2027-01-02T08:00:00Z", 36_000, 0, { projectId: "b", name: "B" });
    const fresh = summariseUsage([a, b], new Date("2027-01-03T08:00:00Z"));
    expect(fresh.projects.map((p) => p.projectId)).toEqual(["b", "a"]);
    expect(fresh.totals.monthToDate.cuHours).toBeCloseTo(11, 6);
    expect(fresh.stale).toBe(false);
    expect(summariseUsage([a, b], new Date(a.snapshotAt.getTime() + 37 * H)).stale).toBe(true);
    expect(summariseUsage([], new Date()).newestAt).toBeNull();
  });
});

describe("push payload schema (R10)", () => {
  const wire = {
    snapshotAt: "2027-01-02T08:00:00.000Z",
    name: "Shoplocal Staging",
    projectId: "bitter-rice-10528239",
    periodStart: "2027-01-01T00:00:00.000Z",
    computeCuSeconds: 4350,
    activeSeconds: 15888,
    endpointCount: 1,
    minCuMilli: 250,
    maxCuMilli: 2000,
    suspendTimeoutSeconds: 300,
  };

  it("accepts 1 to 50 well-formed snapshots", () => {
    expect(neonUsagePushSchema.safeParse({ snapshots: [wire] }).success).toBe(true);
    expect(neonUsagePushSchema.safeParse({ snapshots: Array(50).fill(wire) }).success).toBe(true);
  });

  it.each([
    ["an empty list", { snapshots: [] }],
    ["51 snapshots", { snapshots: Array(51).fill(wire) }],
    ["a negative value", { snapshots: [{ ...wire, activeSeconds: -1 }] }],
    ["a fractional value", { snapshots: [{ ...wire, computeCuSeconds: 1.5 }] }],
    ["a missing field", { snapshots: [{ ...wire, maxCuMilli: undefined }] }],
    ["an extra field", { snapshots: [{ ...wire, key: "napi_x" }] }],
    ["a bad project id", { snapshots: [{ ...wire, projectId: "../x" }] }],
  ])("rejects %s", (_label, body) => {
    expect(neonUsagePushSchema.safeParse(body).success).toBe(false);
  });
});
