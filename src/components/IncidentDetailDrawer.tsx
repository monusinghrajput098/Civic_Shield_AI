import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  CloudRain,
  MapPin,
  ShieldAlert,
  Star,
  X,
} from 'lucide-react';
import type { Department, IncidentRecord, IncidentStatus, ProofPhotos } from '../types/civic';
import { formatDeadlineCountdown, formatRelativeTime } from '../lib/geoUtils';
import { BeforeAfterCompare } from './BeforeAfterCompare';

const DEPARTMENTS: Department[] = [
  'Fire & Hazmat',
  'Emergency Medical (EMS)',
  'Public Works & Utilities',
  'Traffic & Transit',
  'Law Enforcement',
  'Flood & Environmental',
];

const WORKFLOW_STATUSES: IncidentStatus[] = [
  'reported',
  'acknowledged',
  'dispatched',
  'on_scene',
  'resolved',
  'closed',
];

interface IncidentDetailDrawerProps {
  incident: IncidentRecord | null;
  onClose: () => void;
  onUpdated: (updated: IncidentRecord) => void;
}

export function IncidentDetailDrawer({ incident, onClose, onUpdated }: IncidentDetailDrawerProps) {
  const [busy, setBusy] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [csatStars, setCsatStars] = useState<number>(incident?.csatRating ?? 5);
  const [csatComment, setCsatComment] = useState<string>(incident?.csatComment ?? '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setCsatStars(incident?.csatRating ?? 5);
    setCsatComment(incident?.csatComment ?? '');
    setRejectOpen(false);
    setRejectReason('');
    setErrorMsg(null);
  }, [incident?.id, incident?.csatRating, incident?.csatComment]);

  if (!incident) return null;

  const deadline = formatDeadlineCountdown(incident.scheduledDeadline, incident.status);

  const patchIncident = async (patch: Record<string, unknown>) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/incidents/${incident.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.incident) {
        onUpdated(data.incident);
        return;
      }
      if (res.status !== 404 && res.status < 500) {
        throw new Error(typeof data.error === 'string' ? data.error : 'Update failed');
      }
    } catch (err) {
      if (err instanceof Error && err.message !== 'Failed to fetch' && !err.message.includes('NetworkError')) {
        setErrorMsg(err.message);
        setBusy(false);
        return;
      }
    } finally {
      setBusy(false);
    }

    const nextStatus = (patch.status as IncidentStatus | undefined) ?? incident.status;
    const nextDept = (patch.department as Department | undefined) ?? incident.department;
    const localUpdated: IncidentRecord = {
      ...incident,
      ...(patch as Partial<IncidentRecord>),
      status: nextStatus,
      department: nextDept,
      triageAccurate: nextDept === incident.initialDepartment,
      resolvedAt:
        nextStatus === 'resolved' || nextStatus === 'closed'
          ? incident.resolvedAt || new Date().toISOString()
          : incident.resolvedAt,
      updatedAt: new Date().toISOString(),
    };
    onUpdated(localUpdated);
  };

  const handleStatusChange = async (nextStatus: IncidentStatus) => {
    if (nextStatus === 'closed' && !incident.proof.afterUrl) {
      setErrorMsg('Upload an After proof photo below to confirm service completion before closing.');
      return;
    }
    await patchIncident({ status: nextStatus });
  };

  const handleRejectSubmit = async () => {
    if (!rejectReason.trim()) {
      setErrorMsg('Please enter a rejection reason (e.g., duplicate report, unverified location, spam).');
      return;
    }
    await patchIncident({
      status: 'rejected',
      rejectionReason: rejectReason.trim(),
      rejectedBy: 'Command Reviewer',
      rejectedAt: new Date().toISOString(),
    });
    setRejectOpen(false);
  };

  const handleManualEscalate = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/incidents/${incident.id}/escalate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ note: 'Escalated by supervisor from case drawer.' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.incident) {
        onUpdated(data.incident);
        return;
      }
    } catch {
      // fall through to local escalation update
    } finally {
      setBusy(false);
    }

    onUpdated({
      ...incident,
      escalated: true,
      escalationLevel: Math.min(3, incident.escalationLevel + 1) as 0 | 1 | 2 | 3,
      escalatedAt: new Date().toISOString(),
      escalationNotes: 'Escalated by supervisor from case drawer.',
      updatedAt: new Date().toISOString(),
    });
  };

  const handleProofUpdate = async (nextProof: ProofPhotos) => {
    await patchIncident({ proof: nextProof });
  };

  const handleCsatSubmit = async () => {
    await patchIncident({ csatRating: csatStars, csatComment: csatComment.trim() });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex justify-end">
      <div className="bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 w-full max-w-2xl h-full overflow-y-auto shadow-2xl flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 sticky top-0 bg-white dark:bg-slate-900 z-10">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500">
              <span>{incident.id}</span>
              <span>·</span>
              <span className="capitalize">{incident.priority}</span>
              <span>·</span>
              <span>{formatRelativeTime(incident.createdAt)}</span>
              {incident.escalated && (
                <>
                  <span>·</span>
                  <span className="text-red-600 dark:text-red-400 font-semibold inline-flex items-center gap-1">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    Escalated L{incident.escalationLevel}
                  </span>
                </>
              )}
              {incident.status === 'rejected' && (
                <>
                  <span>·</span>
                  <span className="text-slate-600 dark:text-slate-300 font-semibold inline-flex items-center gap-1">
                    <Ban className="w-3.5 h-3.5" />
                    Rejected
                  </span>
                </>
              )}
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-1">
              {incident.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close case drawer"
            className="p-1.5 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-6 text-sm flex-1">
          {errorMsg && (
            <div className="p-3 rounded bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {/* Rejection Banner */}
          {incident.status === 'rejected' && (
            <div className="p-3.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 text-xs space-y-1">
              <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Ban className="w-4 h-4 text-slate-600" />
                Entry Rejected
              </div>
              <p className="text-slate-700 dark:text-slate-300">
                {incident.rejectionReason || 'Marked invalid or duplicate during triage review.'}
              </p>
              {incident.duplicateOfId && (
                <p className="font-mono text-slate-500">Primary Reference: {incident.duplicateOfId}</p>
              )}
            </div>
          )}

          {/* Description & Location + Weather */}
          <div className="space-y-3">
            <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              {incident.description}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                  <MapPin className="w-3.5 h-3.5 text-blue-600" />
                  <span>{incident.locationName}</span>
                </div>
                <div className="text-slate-600 dark:text-slate-400">{incident.address}</div>
                <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {incident.lat.toFixed(5)}, {incident.lng.toFixed(5)}
                </div>
              </div>

              <div className="p-3 rounded border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                  <CloudRain className="w-3.5 h-3.5 text-blue-600" />
                  <span>
                    {incident.weather
                      ? `${incident.weather.tempC}°C · ${incident.weather.conditionText}`
                      : 'Weather Telemetry Unavailable'}
                  </span>
                </div>
                {incident.weather && (
                  <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                    Humidity {incident.weather.humidity}% · Wind {incident.weather.windKph} km/h{' '}
                    {incident.weather.windCardinal} · Rain {incident.weather.precipChance}%
                  </div>
                )}
                <div className="flex items-center gap-1.5 pt-1 text-[11px] font-mono">
                  <Clock className="w-3 h-3 text-slate-400" />
                  <span className={deadline.isOverdue ? 'text-red-600 font-semibold' : 'text-slate-500'}>
                    SLA: {deadline.label}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Workflow Status & Department Routing Controls */}
          <div className="p-4 rounded-md border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Task Progress & Department Routing
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                Routed by: {incident.routedBy === 'auto-addon' ? `Auto-Routing Add-on (${incident.routingConfidence}%)` : 'Manual'}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {WORKFLOW_STATUSES.map((st) => (
                <button
                  key={st}
                  type="button"
                  disabled={busy || incident.status === 'rejected'}
                  onClick={() => handleStatusChange(st)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded border transition-colors capitalize whitespace-nowrap ${
                    incident.status === st
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  } disabled:opacity-50`}
                >
                  {st.replace('_', ' ')}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Assigned Department</label>
                <select
                  value={incident.department}
                  disabled={busy}
                  onChange={(e) => patchIncident({ department: e.target.value })}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                >
                  {DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                {!incident.triageAccurate && (
                  <p className="text-[11px] text-amber-600 mt-1">
                    Reassigned from initial triage ({incident.initialDepartment})
                  </p>
                )}
              </div>

              <div className="flex items-end gap-2">
                {incident.status !== 'rejected' &&
                  incident.status !== 'resolved' &&
                  incident.status !== 'closed' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleManualEscalate}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Escalate Task
                    </button>
                  )}

                {incident.status !== 'rejected' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setRejectOpen((v) => !v)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    Reject Entry
                  </button>
                )}
              </div>
            </div>

            {rejectOpen && (
              <div className="p-3 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                <input
                  type="text"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Enter rejection reason (e.g., Duplicate of INC-2611-01, invalid coordinates)..."
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setRejectOpen(false)}
                    className="px-2.5 py-1 text-xs text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRejectSubmit}
                    className="px-3 py-1 text-xs font-medium rounded bg-slate-900 text-white hover:bg-slate-800"
                  >
                    Confirm Rejection
                  </button>
                </div>
              </div>
            )}

            {incident.escalationNotes && (
              <div className="text-xs text-red-700 dark:text-red-400 bg-red-50/70 dark:bg-red-950/30 p-2.5 rounded border border-red-200 dark:border-red-900">
                {incident.escalationNotes}
              </div>
            )}
          </div>

          {/* Before & After Proof Photos */}
          <div className="p-4 rounded-md border border-slate-200 dark:border-slate-800">
            <BeforeAfterCompare
              proof={incident.proof}
              onUpdateProof={handleProofUpdate}
              disabled={busy || incident.status === 'rejected'}
            />
          </div>

          {/* Citizen CSAT Rating */}
          {(incident.status === 'resolved' || incident.status === 'closed') && (
            <div className="p-4 rounded-md border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Customer Satisfaction (CSAT) Score
                </h4>
                {incident.csatRating && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Recorded ({incident.csatRating}/5)
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setCsatStars(num)}
                    className={`p-1.5 rounded border transition-colors ${
                      num <= csatStars
                        ? 'border-amber-300 bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:border-amber-800'
                        : 'border-slate-200 dark:border-slate-800 text-slate-400'
                    }`}
                    aria-label={`Rate ${num} stars`}
                  >
                    <Star className="w-4 h-4 fill-current" />
                  </button>
                ))}
                <span className="ml-2 text-xs font-mono text-slate-600 dark:text-slate-400">
                  {csatStars} / 5.0
                </span>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={csatComment}
                  onChange={(e) => setCsatComment(e.target.value)}
                  placeholder="Optional citizen feedback note..."
                  className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCsatSubmit}
                  className="px-3 py-1.5 text-xs font-medium rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 whitespace-nowrap"
                >
                  Save CSAT
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
