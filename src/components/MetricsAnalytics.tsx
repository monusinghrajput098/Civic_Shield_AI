import type { MetricsSummary } from '../types/civic';

interface MetricsAnalyticsProps {
  metrics: MetricsSummary;
}

export function MetricsAnalytics({ metrics }: MetricsAnalyticsProps) {
  const trends = metrics.monthlyTrends;

  return (
    <div className="space-y-6">
      {/* Primary 4-KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Triage Accuracy</p>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {metrics.triageAccuracyPct}%
            </span>
            <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
              Auto-routing alignment
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Initial department matched final resolution without re-routing
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Mean Resolution Time</p>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {metrics.meanResolutionHours}h
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {metrics.resolvedIncidents} resolved
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Average elapsed duration from intake to verified closeout
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Customer Satisfaction (CSAT)</p>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {metrics.avgCsatScore.toFixed(2)} <span className="text-sm font-normal text-slate-400">/ 5.0</span>
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {metrics.csatResponseCount} ratings
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Post-resolution citizen feedback across closed cases
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">SLA Escalations & Rejected</p>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {metrics.escalatedIncidents}{' '}
              <span className="text-sm font-normal text-slate-400">/ {metrics.rejectedIncidents} rej</span>
            </span>
            <span className="text-xs text-amber-700 dark:text-amber-400 font-medium">
              {metrics.activeIncidents} active
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Overdue tasks escalated automatically and duplicate records filtered
          </p>
        </div>
      </div>

      {/* Multi-Month Trends + Department Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Monthly Triage Accuracy & Resolution Speed
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              5-month historical trajectory including live current-month records
            </p>
          </div>

          <div className="pt-4 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 font-medium">Month</th>
                  <th className="py-2 font-medium text-right">Cases</th>
                  <th className="py-2 font-medium text-right">Triage Acc.</th>
                  <th className="py-2 font-medium text-right">Resolution</th>
                  <th className="py-2 font-medium text-right">CSAT</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                {trends.map((row) => (
                  <tr key={row.month} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 text-slate-900 dark:text-slate-100 font-medium">{row.month}</td>
                    <td className="py-2.5 text-right text-slate-700 dark:text-slate-300">{row.incidents}</td>
                    <td className="py-2.5 text-right text-emerald-700 dark:text-emerald-400">{row.triageAccuracy}%</td>
                    <td className="py-2.5 text-right text-slate-700 dark:text-slate-300">{row.meanResolutionHours}h</td>
                    <td className="py-2.5 text-right text-slate-900 dark:text-slate-100">{row.csat.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Department Performance & Routing Accuracy
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Live per-department breakdown across active, resolved, and escalated incidents
            </p>
          </div>
          <div className="pt-4 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 font-medium">Department</th>
                  <th className="py-2 font-medium text-right">Active</th>
                  <th className="py-2 font-medium text-right">Resolved</th>
                  <th className="py-2 font-medium text-right">Escalated</th>
                  <th className="py-2 font-medium text-right">Triage</th>
                  <th className="py-2 font-medium text-right">Avg Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {metrics.departmentBreakdown.map((dept) => (
                  <tr key={dept.department} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 font-medium text-slate-900 dark:text-slate-100">
                      {dept.department}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {dept.active}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {dept.resolved}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-red-600 dark:text-red-400">
                      {dept.escalated}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {dept.triageAccuracyPct}%
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {dept.avgResolutionHours > 0 ? `${dept.avgResolutionHours}h` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
