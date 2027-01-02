// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { NeonUsageSection } from "@/components/staff/NeonUsageSection";
import { summariseUsage, type NeonUsageSnapshot } from "@/lib/neon-usage";

/** #1975 R13 — "Neon usage (daily)" on Platform admin → Costs, rendered from fixture snapshots. */

afterEach(cleanup);

function snap(
  day: number,
  cuSeconds: number,
  activeSeconds: number,
  extra: Partial<NeonUsageSnapshot> = {},
): NeonUsageSnapshot {
  return {
    snapshotAt: new Date(Date.UTC(2027, 0, day, 8)),
    name: "Shoplocal Production",
    projectId: "young-glitter-1",
    periodStart: new Date("2027-01-01T00:00:00Z"),
    computeCuSeconds: cuSeconds,
    activeSeconds,
    endpointCount: 1,
    minCuMilli: 250,
    maxCuMilli: 2000,
    suspendTimeoutSeconds: 300,
    ...extra,
  };
}

const snapshots = [
  ...[1, 2, 3, 4].map((d) => snap(d, d * 3_600, d * 14_400)),
  ...[1, 2, 3, 4].map((d) =>
    snap(d, d * 900, d * 3_600, {
      projectId: "bitter-rice-10528239",
      name: "Shoplocal Staging",
      maxCuMilli: 8000,
    }),
  ),
];

function show(now: Date, list = snapshots) {
  return render(<NeonUsageSection report={summariseUsage(list, now)} />).container;
}

describe("Neon usage section (R13)", () => {
  it("shows each project's four figures, its flags with actions, a total, the newest time and the 14-day table", () => {
    const c = show(new Date("2027-01-04T09:00:00Z"));
    const rows = [...c.querySelectorAll("[data-neon-usage-project]")].map((r) =>
      r.getAttribute("data-neon-usage-project"),
    );
    expect(rows).toEqual(["young-glitter-1", "bitter-rice-10528239", "total"]);

    const prod = c.querySelector('[data-neon-usage-project="young-glitter-1"]')!;
    for (const cell of ["last-day", "seven-day", "month-to-date", "projected"]) {
      expect(prod.querySelector(`[data-neon-usage-cell="${cell}"]`)?.textContent).toMatch(
        /\$\d+\.\d{2}.*CU-h.*h awake/,
      );
    }
    // 4 h awake a day and 2 CU: no flags. Staging is allowed 8 CU: MAX_CU, with its action.
    expect(prod.querySelectorAll("[data-neon-usage-flag]").length).toBe(0);
    const staging = c.querySelector('[data-neon-usage-project="bitter-rice-10528239"]')!;
    expect(staging.querySelector('[data-neon-usage-flag="MAX_CU"]')?.textContent).toMatch(
      /max autoscaling to 1–2 CU/,
    );

    expect(c.querySelector('[data-neon-usage="newest"]')?.textContent).toBe(
      "Newest snapshot: 2027-01-04 08:00 UTC.",
    );
    expect(c.querySelectorAll('[data-neon-usage="daily"] tbody tr').length).toBe(2);
    expect(c.querySelector('[data-neon-usage="not-included"]')?.textContent).toMatch(
      /Storage and data transfer are not included/,
    );
    expect(c.querySelector('[data-neon-usage="stale"]')).toBeNull();
  });

  it("marks AWAKE when a database was awake more than 6 hours in the last day", () => {
    const c = show(new Date("2027-01-04T09:00:00Z"), [snap(3, 0, 0), snap(4, 3_600, 7 * 3_600)]);
    expect(c.querySelector('[data-neon-usage-flag="AWAKE"]')).not.toBeNull();
  });

  it("warns when the newest snapshot is over 36 hours old", () => {
    const c = show(new Date("2027-01-06T09:00:00Z"));
    expect(c.querySelector('[data-neon-usage="stale"]')?.textContent).toMatch(
      /more than 36 hours old/,
    );
  });

  it("with no snapshots, says the collector hasn't reported and names the runbook section", () => {
    const c = show(new Date("2027-01-04T09:00:00Z"), []);
    expect(c.querySelector('[data-neon-usage="empty"]')?.textContent).toMatch(
      /Daily Neon usage report \(#1975\)/,
    );
    expect(c.querySelector('[data-neon-usage="projects"]')).toBeNull();
  });

  it("a failed read shows 'unavailable', never an empty or zero report", () => {
    const c = render(<NeonUsageSection report={null} />).container;
    expect(c.querySelector('[data-neon-usage="unavailable"]')).not.toBeNull();
    expect(c.textContent).not.toMatch(/\$0\.00/);
  });

  it("shows 'not enough data' for a project with one snapshot", () => {
    const c = show(new Date("2027-01-04T09:00:00Z"), [snap(4, 3_600, 3_600)]);
    expect(c.querySelector('[data-neon-usage-cell="last-day"]')?.textContent).toBe(
      "not enough data",
    );
  });
});
