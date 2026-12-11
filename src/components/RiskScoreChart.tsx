import { useState } from 'react';
import { AlertCircle, CheckCircle2, ShieldAlert, TrendingDown, TrendingUp } from 'lucide-react';
import type { UserResponder } from '../types/civic';

interface RiskScoreChartProps {
  responders: UserResponder[];
  onToggleStability?: (responder: UserResponder, next: 'stable' | 'unstable' | 'offline') => void;
}

function riskBand(score: number): { label: string; colorClass: string; barHex: string } {
  if (score >= 35) {
    return {
      label: 'High Risk',
      colorClass: 'text-red-600 dark:text-red-400',
      barHex: '#DC2626',
    };
  }
  if (score >= 18) {
    return {
      label: 'Moderate Risk',
      colorClass: 'text-amber-600 dark:text-amber-400',
      barHex: '#D97706',
    };
  }
  return {
    label: 'Low Risk',
    colorClass: 'text-emerald-600 dark:text-emerald-400',
    barHex: '#16A34A',
  };
}

export function RiskScoreChart({ responders, onToggleStability }: RiskScoreChartProps) {
  const sorted = [...responders].sort((a, b) => b.riskScore - a.riskScore);
  const [selectedId, setSelectedId] = useState<string>(sorted[0]?.id || '');

  const selected = sorted.find((r) => r.id === selectedId) || sorted[0];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Risk Score vs Completion Rate Comparison SVG Chart */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-start justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                User Operational Risk Score vs. Task Completion Rate
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Risk Index (0–100, lower is better) = 45% Uncompleted + 35% Overdue SLA + 20% Escalation Rate. Click any responder bar to inspect monthly trend.
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-500 shrink-0">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-800 dark:bg-slate-200 inline-block" />
                Completion %
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-red-600 inline-block" />
                Risk Score
              </span>
            </div>
          </div>

          <div className="pt-4 space-y-3">
            {sorted.map((r) => {
              const completionRate = r.tasksAssigned
                ? Math.round((r.tasksCompleted / r.tasksAssigned) * 100)
                : 100;
              const band = riskBand(r.riskScore);
              const isSelected = selected?.id === r.id;

              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedId(r.id)}
                  className={`w-full text-left p-3 rounded-md border transition-colors ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/20'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-4 text-xs mb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded bg-slate-900 dark:bg-slate-700 text-white font-mono text-[11px] font-semibold flex items-center justify-center shrink-0">
                        {r.avatarInitials}
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {r.name}
                      </span>
                      <span className="text-slate-400 hidden sm:inline">·</span>
                      <span className="text-slate-500 dark:text-slate-400 truncate hidden sm:inline">
                        {r.department}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
                      <span className="text-slate-600 dark:text-slate-300">
                        {completionRate}% done
                      </span>
                      <span className={`font-semibold ${band.colorClass}`}>
                        Risk {r.riskScore}
                      </span>
                    </div>
                  </div>

                  {/* Dual horizontal SVG-style metric bars */}
                  <div className="space-y-1.5">
                    <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-slate-800 dark:bg-slate-300 rounded-full transition-all duration-300"
                        style={{ width: `${completionRate}%` }}
                      />
                    </div>
                    <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${r.riskScore}%`, backgroundColor: band.barHex }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Selected Responder Historical Risk Trajectory Chart */}
        {selected && (
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-start justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Historical Risk Trajectory
                  </p>
                  <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {selected.name}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {selected.role} · {selected.department}
                  </p>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className={`text-2xl font-bold ${riskBand(selected.riskScore).colorClass}`}>
                    {selected.riskScore}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {riskBand(selected.riskScore).label}
                  </div>
                </div>
              </div>

              {/* Clean SVG Multi-Month Line Chart */}
              <div className="py-5">
                {(() => {
                  const pts = selected.historyMonthly;
                  const width = 360;
                  const height = 160;
                  const padX = 28;
                  const padY = 18;
                  const usableW = width - padX * 2;
                  const usableH = height - padY * 2;

                  const mapX = (idx: number) =>
                    pts.length <= 1 ? padX : padX + (idx / (pts.length - 1)) * usableW;
                  const mapY = (val: number) => padY + usableH - (Math.min(100, Math.max(0, val)) / 100) * usableH;

                  const riskPath = pts
                    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapX(i).toFixed(1)} ${mapY(p.riskScore).toFixed(1)}`)
                    .join(' ');
                  const compPath = pts
                    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapX(i).toFixed(1)} ${mapY(p.completionRate).toFixed(1)}`)
                    .join(' ');

                  return (
                    <svg viewBox={`0 0 ${width} ${height + 24}`} className="w-full h-auto overflow-visible">
                      {[0, 25, 50, 75, 100].map((tick) => {
                        const y = mapY(tick);
                        return (
                          <g key={tick}>
                            <line
                              x1={padX}
                              y1={y}
                              x2={width - padX}
                              y2={y}
                              stroke="currentColor"
                              className="text-slate-200 dark:text-slate-800"
                              strokeDasharray="2 3"
                            />
                            <text
                              x={padX - 6}
                              y={y + 3}
                              textAnchor="end"
                              className="fill-slate-400 text-[9px] font-mono"
                            >
                              {tick}
                            </text>
                          </g>
                        );
                      })}

                      <path d={compPath} fill="none" stroke="#2563EB" strokeWidth="2.2" />
                      <path d={riskPath} fill="none" stroke="#DC2626" strokeWidth="2.2" />

                      {pts.map((p, i) => (
                        <g key={p.month}>
                          <circle cx={mapX(i)} cy={mapY(p.completionRate)} r="3.5" fill="#2563EB" />
                          <circle cx={mapX(i)} cy={mapY(p.riskScore)} r="3.5" fill="#DC2626" />
                          <text
                            x={mapX(i)}
                            y={height + 14}
                            textAnchor="middle"
                            className="fill-slate-500 text-[10px] font-mono"
                          >
                            {p.month.slice(5)}
                          </text>
                        </g>
                      ))}
                    </svg>
                  );
                })()}
                <div className="flex items-center justify-center gap-5 text-xs text-slate-500 mt-1">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-blue-600 inline-block" />
                    Completion Rate %
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-red-600 inline-block" />
                    Operational Risk Score
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs">
              <div>
                <span className="text-slate-500 block">Tasks Completed</span>
                <span className="font-mono tabular-nums font-semibold text-sm text-slate-900 dark:text-slate-100">
                  {selected.tasksCompleted} / {selected.tasksAssigned}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">On-Time SLA</span>
                <span className="font-mono tabular-nums font-semibold text-sm text-slate-900 dark:text-slate-100">
                  {selected.tasksAssigned ? Math.round((selected.tasksOnTime / selected.tasksAssigned) * 100) : 100}%
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Avg Resolution</span>
                <span className="font-mono tabular-nums font-semibold text-sm text-slate-900 dark:text-slate-100">
                  {selected.avgResolutionHours} hrs
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Escalations / Overdue</span>
                <span className="font-mono tabular-nums font-semibold text-sm text-slate-900 dark:text-slate-100">
                  {selected.escalationsTriggered} / {selected.tasksOverdue}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Responder Performance & Connectivity Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Responder Risk Ledger & Connectivity State
          </h3>
          <span className="text-xs text-slate-500">
            Updates live as tasks resolve or breach SLA deadlines
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4 font-medium">Responder</th>
                <th className="py-2.5 px-4 font-medium">Department</th>
                <th className="py-2.5 px-4 font-medium text-right">Completion</th>
                <th className="py-2.5 px-4 font-medium text-right">Overdue</th>
                <th className="py-2.5 px-4 font-medium text-right">CSAT</th>
                <th className="py-2.5 px-4 font-medium text-right">Risk Score</th>
                <th className="py-2.5 px-4 font-medium">Network / SMS Fallback</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {sorted.map((r) => {
                const compPct = r.tasksAssigned ? Math.round((r.tasksCompleted / r.tasksAssigned) * 100) : 100;
                const band = riskBand(r.riskScore);
                const prevRisk = r.historyMonthly[r.historyMonthly.length - 2]?.riskScore ?? r.riskScore;
                const delta = r.riskScore - prevRisk;

                return (
                  <tr
                    key={r.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{r.name}</div>
                      <div className="text-[11px] text-slate-500">{r.role}</div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">{r.department}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {compPct}% ({r.tasksCompleted}/{r.tasksAssigned})
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {r.tasksOverdue}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {r.avgCsat.toFixed(1)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      <span className={`inline-flex items-center gap-1 font-semibold ${band.colorClass}`}>
                        {r.riskScore >= 35 ? (
                          <ShieldAlert className="w-3.5 h-3.5" />
                        ) : r.riskScore >= 18 ? (
                          <AlertCircle className="w-3.5 h-3.5" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        {r.riskScore}
                      </span>
                      {delta !== 0 && (
                        <span className="ml-1.5 text-[11px] text-slate-400 inline-flex items-center">
                          {delta > 0 ? (
                            <TrendingUp className="w-3 h-3 text-red-500" />
                          ) : (
                            <TrendingDown className="w-3 h-3 text-emerald-500" />
                          )}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4">
                      {onToggleStability ? (
                        <select
                          aria-label={`Connectivity for ${r.name}`}
                          value={r.internetStability}
                          onChange={(e) =>
                            onToggleStability(
                              r,
                              e.target.value as 'stable' | 'unstable' | 'offline'
                            )
                          }
                          className="text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-slate-700 dark:text-slate-200"
                        >
                          <option value="stable">Stable Internet</option>
                          <option value="unstable">Unstable (SMS Auto)</option>
                          <option value="offline">Offline (SMS Only)</option>
                        </select>
                      ) : (
                        <span className="font-mono text-slate-600">{r.internetStability}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
