import { z } from "zod";

/**
 * #1975 — the daily Neon usage report's figures and flags. Pure: no Prisma, no request context, no
 * clock of its own (`now` is passed in), so the page, the ingest route and the owner's collector
 * (`scripts/neon-usage-report.ts`) all share one definition and the tests need no doubles.
 *
 * WHAT A SNAPSHOT IS. Neon reports a project's compute as CUMULATIVE totals for the current billing
 * period, which starts on the 1st of the month: `compute_time_seconds` (CU-seconds, i.e. compute size
 * × time awake) and `active_time_seconds` (wall time awake). So a single reading says nothing about
 * a day; a day is the difference between two readings, scaled to 24 hours. A new billing period
 * restarts the totals at zero, so a pair that straddles one is read from the later snapshot alone.
 *
 * WHAT IT LEAVES OUT. Storage, restore history and data transfer are billed too, but are small next to
 * compute at this platform's data sizes. Every dollar figure here is compute only, and the page says
 * so.
 */

/** Neon Launch plan, compute: $0.106 per CU-hour (read from neon.com/pricing on 2 Jan 2027). */
export const NEON_COMPUTE_USD_PER_CU_HOUR = 0.106;

/** A "day" pairs a snapshot with the newest one at least this much older. */
export const MIN_DAY_GAP_HOURS = 20;
/** The newest snapshot is reported as stale after this long: the daily task has stopped. */
export const STALE_AFTER_HOURS = 36;

export const AWAKE_FLAG_HOURS = 6;
export const MAX_CU_FLAG_MILLI = 2000;
export const RISING_FLAG_RATIO = 1.5;
export const RISING_FLAG_MIN_USD = 0.05;

export const MAX_SNAPSHOTS_PER_PUSH = 50;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

const count = z.number().int().nonnegative();

/** One snapshot as the collector sends it (ISO strings) and the ingest route accepts it. */
export const neonUsageSnapshotWireSchema = z
  .object({
    snapshotAt: z.string().datetime(),
    name: z.string().min(1).max(200),
    projectId: z.string().regex(/^[a-z0-9-]{1,100}$/),
    periodStart: z.string().datetime(),
    computeCuSeconds: count,
    activeSeconds: count,
    endpointCount: count,
    minCuMilli: count,
    maxCuMilli: count,
    suspendTimeoutSeconds: count,
  })
  .strict();

export const neonUsagePushSchema = z
  .object({
    snapshots: z.array(neonUsageSnapshotWireSchema).min(1).max(MAX_SNAPSHOTS_PER_PUSH),
  })
  .strict();

export type NeonUsageSnapshotWire = z.infer<typeof neonUsageSnapshotWireSchema>;
export type NeonUsagePush = z.infer<typeof neonUsagePushSchema>;

/** A stored snapshot, as the repository returns it. */
export interface NeonUsageSnapshot {
  snapshotAt: Date;
  name: string;
  projectId: string;
  periodStart: Date;
  computeCuSeconds: number;
  activeSeconds: number;
  endpointCount: number;
  minCuMilli: number;
  maxCuMilli: number;
  suspendTimeoutSeconds: number;
}

export function fromWire(s: NeonUsageSnapshotWire): NeonUsageSnapshot {
  return { ...s, snapshotAt: new Date(s.snapshotAt), periodStart: new Date(s.periodStart) };
}

export interface UsageFigure {
  cuHours: number;
  awakeHours: number;
  /** Compute dollars, rounded to cents. */
  usd: number;
}

export type UsageFlag = "AWAKE" | "MAX_CU" | "RISING";

/** What the page says to do about each flag. */
export const FLAG_ACTION: Readonly<Record<UsageFlag, string>> = {
  AWAKE: `Awake more than ${AWAKE_FLAG_HOURS} hours in the last day. Check what keeps it awake (bots, a scheduled job, a monitor calling a database route), and whether its Worker is behind the edge cache.`,
  MAX_CU: `Can scale above ${MAX_CU_FLAG_MILLI / 1000} CU. Set its endpoint's max autoscaling to 1–2 CU in the Neon console, so a burst of traffic can't multiply the cost.`,
  RISING: `The last day cost over ${Math.round((RISING_FLAG_RATIO - 1) * 100)}% more than the 7-day average. Look at that day's traffic before it becomes the new normal.`,
};

export interface DailyPoint {
  /** UTC date (YYYY-MM-DD) of the later snapshot of the pair. */
  date: string;
  usd: number;
}

export interface ProjectUsage {
  projectId: string;
  name: string;
  latestAt: Date;
  /** `null` is "not enough data": no snapshot far enough before the latest. Never shown as zero. */
  lastDay: UsageFigure | null;
  sevenDayAverage: UsageFigure | null;
  monthToDate: UsageFigure;
  projectedMonth: UsageFigure;
  minCuMilli: number;
  maxCuMilli: number;
  flags: UsageFlag[];
  /** Up to the last 14 day figures, oldest first. */
  daily: DailyPoint[];
}

export interface UsageReport {
  projects: ProjectUsage[];
  /** Sums over projects. `lastDay` sums only the projects that have one. */
  totals: { lastDay: UsageFigure | null; monthToDate: UsageFigure; projectedMonth: UsageFigure };
  newestAt: Date | null;
  stale: boolean;
}

function roundCents(usd: number): number {
  return Math.round(usd * 100) / 100;
}

function figure(cuSeconds: number, activeSeconds: number): UsageFigure {
  const cuHours = cuSeconds / 3600;
  return {
    cuHours,
    awakeHours: activeSeconds / 3600,
    usd: roundCents(cuHours * NEON_COMPUTE_USD_PER_CU_HOUR),
  };
}

function scale(f: UsageFigure, by: number): UsageFigure {
  const cuHours = f.cuHours * by;
  return {
    cuHours,
    awakeHours: f.awakeHours * by,
    usd: roundCents(cuHours * NEON_COMPUTE_USD_PER_CU_HOUR),
  };
}

function sum(figures: UsageFigure[]): UsageFigure {
  const cuHours = figures.reduce((t, f) => t + f.cuHours, 0);
  return {
    cuHours,
    awakeHours: figures.reduce((t, f) => t + f.awakeHours, 0),
    usd: roundCents(figures.reduce((t, f) => t + f.usd, 0)),
  };
}

function sameInstant(a: Date, b: Date): boolean {
  return a.getTime() === b.getTime();
}

/**
 * The day figure between an earlier snapshot `p` and a later one `l`, scaled to 24 hours. Across a
 * billing-period reset the earlier totals belong to the previous period, so `l`'s own totals are
 * scaled by the time since its period began.
 */
export function dayFigureBetween(p: NeonUsageSnapshot, l: NeonUsageSnapshot): UsageFigure {
  if (sameInstant(p.periodStart, l.periodStart)) {
    const elapsed = l.snapshotAt.getTime() - p.snapshotAt.getTime();
    const raw = figure(
      Math.max(0, l.computeCuSeconds - p.computeCuSeconds),
      Math.max(0, l.activeSeconds - p.activeSeconds),
    );
    return scale(raw, DAY_MS / elapsed);
  }
  const sincePeriod = Math.max(HOUR_MS, l.snapshotAt.getTime() - l.periodStart.getTime());
  return scale(figure(l.computeCuSeconds, l.activeSeconds), DAY_MS / sincePeriod);
}

/** Newest snapshot in `older` (sorted oldest first) at least MIN_DAY_GAP_HOURS before `at`. */
function partnerFor(older: NeonUsageSnapshot[], at: Date): NeonUsageSnapshot | null {
  const cutoff = at.getTime() - MIN_DAY_GAP_HOURS * HOUR_MS;
  for (let i = older.length - 1; i >= 0; i--) {
    if (older[i].snapshotAt.getTime() <= cutoff) return older[i];
  }
  return null;
}

/** Day figures walking back from the latest snapshot, newest first, no older than `windowMs`. */
function dayChain(
  sorted: NeonUsageSnapshot[],
  windowMs: number,
): { later: NeonUsageSnapshot; f: UsageFigure }[] {
  const chain: { later: NeonUsageSnapshot; f: UsageFigure }[] = [];
  const earliest = sorted[sorted.length - 1].snapshotAt.getTime() - windowMs;
  let later = sorted[sorted.length - 1];
  for (;;) {
    const before = sorted.filter((s) => s.snapshotAt < later.snapshotAt);
    const p = partnerFor(before, later.snapshotAt);
    if (!p || p.snapshotAt.getTime() < earliest) break;
    chain.push({ later, f: dayFigureBetween(p, later) });
    later = p;
  }
  return chain;
}

function daysInMonthOf(d: Date): number {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
}

export function flagsFor(
  lastDay: UsageFigure | null,
  average: UsageFigure | null,
  maxCuMilli: number,
): UsageFlag[] {
  const flags: UsageFlag[] = [];
  if (lastDay && lastDay.awakeHours > AWAKE_FLAG_HOURS) flags.push("AWAKE");
  if (maxCuMilli > MAX_CU_FLAG_MILLI) flags.push("MAX_CU");
  if (
    lastDay &&
    average &&
    lastDay.usd > average.usd * RISING_FLAG_RATIO &&
    lastDay.usd - average.usd > RISING_FLAG_MIN_USD
  )
    flags.push("RISING");
  return flags;
}

/** One project's figures from its snapshots (any order; at least one). */
export function summariseProject(snapshots: NeonUsageSnapshot[]): ProjectUsage {
  const sorted = [...snapshots].sort((a, b) => a.snapshotAt.getTime() - b.snapshotAt.getTime());
  const latest = sorted[sorted.length - 1];

  const week = dayChain(sorted, 7 * DAY_MS);
  const lastDay = week.length > 0 ? week[0].f : null;
  const sevenDayAverage =
    week.length > 0 ? scale(sum(week.map((d) => d.f)), 1 / week.length) : null;

  const monthToDate = figure(latest.computeCuSeconds, latest.activeSeconds);
  const elapsedDays =
    Math.max(HOUR_MS, latest.snapshotAt.getTime() - latest.periodStart.getTime()) / DAY_MS;
  const projectedMonth = scale(monthToDate, daysInMonthOf(latest.periodStart) / elapsedDays);

  const daily = dayChain(sorted, 14 * DAY_MS)
    .slice(0, 14)
    .reverse()
    .map((d) => ({ date: d.later.snapshotAt.toISOString().slice(0, 10), usd: d.f.usd }));

  return {
    projectId: latest.projectId,
    name: latest.name,
    latestAt: latest.snapshotAt,
    lastDay,
    sevenDayAverage,
    monthToDate,
    projectedMonth,
    minCuMilli: latest.minCuMilli,
    maxCuMilli: latest.maxCuMilli,
    flags: flagsFor(lastDay, sevenDayAverage, latest.maxCuMilli),
    daily,
  };
}

/** Every project's figures, sorted by month-to-date dollars (highest first), plus totals. */
export function summariseUsage(snapshots: NeonUsageSnapshot[], now: Date): UsageReport {
  const byProject = new Map<string, NeonUsageSnapshot[]>();
  for (const s of snapshots) {
    const list = byProject.get(s.projectId) ?? [];
    list.push(s);
    byProject.set(s.projectId, list);
  }
  const projects = [...byProject.values()]
    .map(summariseProject)
    .sort((a, b) => b.monthToDate.usd - a.monthToDate.usd || a.name.localeCompare(b.name));

  const withLastDay = projects.flatMap((p) => (p.lastDay ? [p.lastDay] : []));
  const newestAt = projects.reduce<Date | null>(
    (n, p) => (n === null || p.latestAt > n ? p.latestAt : n),
    null,
  );
  return {
    projects,
    totals: {
      lastDay: withLastDay.length > 0 ? sum(withLastDay) : null,
      monthToDate: sum(projects.map((p) => p.monthToDate)),
      projectedMonth: sum(projects.map((p) => p.projectedMonth)),
    },
    newestAt,
    stale: newestAt !== null && now.getTime() - newestAt.getTime() > STALE_AFTER_HOURS * HOUR_MS,
  };
}
