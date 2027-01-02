import {
  FLAG_ACTION,
  STALE_AFTER_HOURS,
  type ProjectUsage,
  type UsageFigure,
  type UsageReport,
} from "@/lib/neon-usage";

/**
 * #1975 — "Neon usage (daily)" on Platform admin → Costs. Renders `lib/neon-usage.ts`'s report of the
 * snapshots the owner's daily collector pushes. `report === null` means the read failed, which is
 * shown as unavailable, never as zero (the page's rule for live usage).
 */

const RUNBOOK_SECTION = "Daily Neon usage report (#1975)";

function usd(n: number): string {
  return `$${n.toFixed(2)}`;
}

function hours(n: number): string {
  return `${n.toFixed(1)} h`;
}

function FigureCell({ f, testId }: { f: UsageFigure | null; testId: string }) {
  if (f === null) {
    return (
      <td data-neon-usage-cell={testId} className="px-3 py-2 text-slate-500">
        not enough data
      </td>
    );
  }
  return (
    <td data-neon-usage-cell={testId} className="px-3 py-2">
      <span className="font-semibold text-slate-900">{usd(f.usd)}</span>
      <span className="block text-xs text-slate-500">
        {f.cuHours.toFixed(2)} CU-h · {hours(f.awakeHours)} awake
      </span>
    </td>
  );
}

function when(d: Date): string {
  return d.toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

function cu(milli: number): string {
  return `${(milli / 1000).toString()} CU`;
}

function ProjectRow({ p }: { p: ProjectUsage }) {
  return (
    <tr data-neon-usage-project={p.projectId} className="border-t border-black/5 align-top">
      <td className="px-3 py-2">
        <span className="font-semibold text-slate-900">{p.name}</span>
        <span className="block text-xs text-slate-500">
          {p.projectId} · {cu(p.minCuMilli)}–{cu(p.maxCuMilli)}
        </span>
      </td>
      <FigureCell f={p.lastDay} testId="last-day" />
      <FigureCell f={p.sevenDayAverage} testId="seven-day" />
      <FigureCell f={p.monthToDate} testId="month-to-date" />
      <FigureCell f={p.projectedMonth} testId="projected" />
      <td className="px-3 py-2">
        {p.flags.length === 0 ? (
          <span className="text-xs text-slate-500">None</span>
        ) : (
          <ul className="space-y-1">
            {p.flags.map((flag) => (
              <li key={flag} data-neon-usage-flag={flag} className="text-xs text-slate-700">
                <span className="mr-1 rounded bg-amber-100 px-1.5 py-0.5 font-bold text-amber-900">
                  {flag}
                </span>
                {FLAG_ACTION[flag]}
              </li>
            ))}
          </ul>
        )}
      </td>
    </tr>
  );
}

function DailyTable({ projects }: { projects: ProjectUsage[] }) {
  const dates = [...new Set(projects.flatMap((p) => p.daily.map((d) => d.date)))].sort();
  if (dates.length === 0) return null;
  return (
    <div className="mt-6 overflow-x-auto">
      <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-600">
        Daily compute cost, last 14 days
      </h3>
      <table data-neon-usage="daily" className="min-w-full text-left text-xs">
        <thead>
          <tr className="text-slate-500">
            <th className="px-2 py-1 font-semibold">Project</th>
            {dates.map((d) => (
              <th key={d} className="px-2 py-1 font-semibold">
                {d.slice(5)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {projects.map((p) => {
            const byDate = new Map(p.daily.map((d) => [d.date, d.usd]));
            return (
              <tr key={p.projectId} className="border-t border-black/5">
                <td className="px-2 py-1 font-semibold text-slate-900">{p.name}</td>
                {dates.map((d) => (
                  <td key={d} className="px-2 py-1 text-slate-700">
                    {byDate.has(d) ? usd(byDate.get(d) as number) : "–"}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function NeonUsageSection({ report }: { report: UsageReport | null }) {
  return (
    <section data-section="neon-usage" className="mb-10">
      <h2 className="text-xl font-bold text-slate-900">Neon usage (daily)</h2>
      <p className="mt-1 mb-4 text-sm text-slate-500">
        Database compute per Neon project, from the daily report the owner&apos;s machine sends. A
        database costs money only while it is awake, so hours awake is what bot traffic drives up.
      </p>

      {report === null ? (
        <p data-neon-usage="unavailable" className="text-sm text-slate-700">
          Neon usage is unavailable: the snapshots could not be read.
        </p>
      ) : report.projects.length === 0 ? (
        <p data-neon-usage="empty" className="text-sm text-slate-700">
          The daily collector hasn&apos;t reported yet. Setup is in the operator runbook, &ldquo;
          {RUNBOOK_SECTION}&rdquo;.
        </p>
      ) : (
        <>
          {report.stale && (
            <p
              data-neon-usage="stale"
              className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
            >
              The newest snapshot is more than {STALE_AFTER_HOURS} hours old, so the daily task may
              have stopped. See the operator runbook, &ldquo;{RUNBOOK_SECTION}&rdquo;.
            </p>
          )}
          <div className="overflow-x-auto">
            <table data-neon-usage="projects" className="min-w-full text-left text-sm">
              <thead>
                <tr className="text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2 font-semibold">Project</th>
                  <th className="px-3 py-2 font-semibold">Last day</th>
                  <th className="px-3 py-2 font-semibold">7-day average</th>
                  <th className="px-3 py-2 font-semibold">Month to date</th>
                  <th className="px-3 py-2 font-semibold">Projected month</th>
                  <th className="px-3 py-2 font-semibold">Flags</th>
                </tr>
              </thead>
              <tbody>
                {report.projects.map((p) => (
                  <ProjectRow key={p.projectId} p={p} />
                ))}
                <tr
                  data-neon-usage-project="total"
                  className="border-t-2 border-black/10 align-top"
                >
                  <td className="px-3 py-2 font-bold text-slate-900">Total</td>
                  <FigureCell f={report.totals.lastDay} testId="last-day" />
                  <td className="px-3 py-2" />
                  <FigureCell f={report.totals.monthToDate} testId="month-to-date" />
                  <FigureCell f={report.totals.projectedMonth} testId="projected" />
                  <td className="px-3 py-2" />
                </tr>
              </tbody>
            </table>
          </div>
          {report.newestAt && (
            <p data-neon-usage="newest" className="mt-2 text-xs text-slate-500">
              Newest snapshot: {when(report.newestAt)}.
            </p>
          )}
          <DailyTable projects={report.projects} />
        </>
      )}

      <p data-neon-usage="not-included" className="mt-4 text-xs text-slate-500">
        Compute only, at the Launch plan&apos;s rate. Storage and data transfer are not included.
        Projects without a key on the owner&apos;s machine are not listed.
      </p>
    </section>
  );
}
