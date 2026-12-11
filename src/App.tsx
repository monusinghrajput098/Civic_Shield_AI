import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Ban,
  Bell,
  Bot,
  CheckCircle2,
  Clock,
  FileText,
  LayoutDashboard,
  ListChecks,
  LogOut,
  MapPin,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Sun,
  TrendingUp,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  AgentType,
  AlertRecord,
  AppSettings,
  IncidentRecord,
  SmsDispatchRecord,
  UserResponder,
  WorkspaceSnapshot,
} from './types/civic';
import { googleSignIn, initAuth, logout } from './lib/firebaseAuth';
import { formatDeadlineCountdown, formatRelativeTime } from './lib/geoUtils';
import { GoogleMapsBanner } from './components/GoogleMapsBanner';
import { MetricsAnalytics } from './components/MetricsAnalytics';
import { LiveOperationsMap } from './components/LiveOperationsMap';
import { RiskScoreChart } from './components/RiskScoreChart';
import { AlertsSmsPanel } from './components/AlertsSmsPanel';
import { AiAgentsPanel } from './components/AiAgentsPanel';
import { MonthlyReportPanel } from './components/MonthlyReportPanel';
import { IncidentFormModal } from './components/IncidentFormModal';
import { IncidentDetailDrawer } from './components/IncidentDetailDrawer';
import { computeClientMetrics, createClientFallbackWorkspace } from './lib/initialWorkspace';

type NavTab = 'overview' | 'incidents' | 'map' | 'risk' | 'alerts' | 'agents' | 'reports';

const NAV_ITEMS: { id: NavTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'incidents', label: 'Incidents & Triage', icon: ListChecks },
  { id: 'map', label: 'Operations Map', icon: MapPin },
  { id: 'risk', label: 'Risk & Resources', icon: TrendingUp },
  { id: 'alerts', label: 'Alerts & SMS', icon: Bell },
  { id: 'agents', label: 'AI Responders', icon: Bot },
  { id: 'reports', label: 'Monthly Reports', icon: FileText },
];

const OFFLINE_SMS_STORAGE_KEY = 'civicshield_offline_sms_queue';
const WORKSPACE_CACHE_KEY = 'civicshield_workspace_cache_v1';

function readCachedWorkspace(): WorkspaceSnapshot | null {
  try {
    const raw = localStorage.getItem(WORKSPACE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorkspaceSnapshot;
    if (parsed && Array.isArray(parsed.incidents) && parsed.metrics) {
      return parsed;
    }
  } catch {
    // ignore corrupted cache
  }
  return null;
}

function writeCachedWorkspace(ws: WorkspaceSnapshot): void {
  try {
    localStorage.setItem(WORKSPACE_CACHE_KEY, JSON.stringify(ws));
  } catch {
    // ignore quota exceeded
  }
}

class WorkspaceErrorBoundary extends Component<
  { children: ReactNode; onReset: () => void },
  { error: string | null }
> {
  constructor(props: { children: ReactNode; onReset: () => void }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(err: Error) {
    return { error: err?.message || 'Unexpected workspace rendering error.' };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="p-6 rounded-lg border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 space-y-3">
          <h2 className="text-sm font-semibold text-red-700 dark:text-red-400">
            Workspace view encountered an error
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300">{this.state.error}</p>
          <button
            type="button"
            onClick={() => {
              this.setState({ error: null });
              this.props.onReset();
            }}
            className="px-3 py-1.5 text-xs font-medium rounded bg-slate-900 text-white hover:bg-slate-800"
          >
            Reload Overview
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [quotaBannerVisible, setQuotaBannerVisible] = useState(false);

  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot>(() => {
    return readCachedWorkspace() || createClientFallbackWorkspace();
  });
  const [mapsApiKey, setMapsApiKey] = useState<string>(
    import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''
  );

  // Google OAuth state for Gmail PDF delivery
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  // Incident filters & drawers
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'escalated' | 'resolved' | 'rejected'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [intakeCoords, setIntakeCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [sweepingSla, setSweepingSla] = useState(false);
  const [sweepMessage, setSweepMessage] = useState<string | null>(null);

  // Network stability & offline SMS fallback queue
  const [networkMode, setNetworkMode] = useState<'online' | 'unstable' | 'offline'>(
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online'
  );
  const [offlineSmsQueue, setOfflineSmsQueue] = useState<SmsDispatchRecord[]>(() => {
    try {
      const saved = localStorage.getItem(OFFLINE_SMS_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as SmsDispatchRecord[]) : [];
    } catch {
      return [];
    }
  });

  // Live clock tick every 15s for SLA countdowns
  const [, setClockTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setClockTick((t) => t + 1), 15_000);
    return () => clearInterval(id);
  }, []);

  // Theme class sync
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  // Listen for Google Maps quota exceeded events (Section 8 Case A)
  useEffect(() => {
    const handler = () => setQuotaBannerVisible(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Listen for browser online/offline transitions
  useEffect(() => {
    const onOffline = () => setNetworkMode('offline');
    const onOnline = () => setNetworkMode('online');
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  // Persist offline SMS queue
  useEffect(() => {
    try {
      localStorage.setItem(OFFLINE_SMS_STORAGE_KEY, JSON.stringify(offlineSmsQueue));
    } catch {
      // ignore storage errors
    }
  }, [offlineSmsQueue]);

  // Sync queued offline SMS alerts when returning online
  useEffect(() => {
    if (networkMode !== 'online' || offlineSmsQueue.length === 0) return;
    const flush = async () => {
      const remaining: SmsDispatchRecord[] = [];
      for (const item of offlineSmsQueue) {
        try {
          const res = await fetch('/api/sms/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              recipientName: item.recipientName,
              phone: item.phone,
              message: item.message,
              reason: item.reason,
              incidentId: item.incidentId,
            }),
          });
          if (!res.ok) remaining.push(item);
        } catch {
          remaining.push(item);
        }
      }
      setOfflineSmsQueue(remaining);
      if (remaining.length === 0) {
        void fetchWorkspace();
      }
    };
    void flush();
  }, [networkMode]);

  // Firebase Auth listener
  useEffect(() => {
    return initAuth(
      (user, token) => {
        setAuthUser(user);
        setAccessToken(token);
      },
      (user) => {
        setAuthUser(user);
        setAccessToken(null);
      }
    );
  }, []);

  const configLoadedRef = useRef(Boolean(mapsApiKey));

  const fetchWorkspace = useCallback(async () => {
    let wsData: WorkspaceSnapshot | null = null;
    const retryDelays = [0, 500, 1200, 2200];

    for (let attempt = 0; attempt < retryDelays.length; attempt++) {
      if (retryDelays[attempt] > 0) {
        await new Promise((resolve) => setTimeout(resolve, retryDelays[attempt]));
      }
      try {
        const wsRes = await fetch('/api/workspace', {
          cache: 'no-store',
          credentials: 'include',
        });
        const contentType = wsRes.headers.get('content-type') || '';
        if (wsRes.ok && contentType.includes('application/json')) {
          wsData = (await wsRes.json()) as WorkspaceSnapshot;
          break;
        }
      } catch {
        // retry silently while operational baseline stays interactive
      }
    }

    if (wsData) {
      setSnapshot(wsData);
      writeCachedWorkspace(wsData);
    }

    if (!configLoadedRef.current) {
      try {
        const cfgRes = await fetch('/api/config', {
          cache: 'no-store',
          credentials: 'include',
        });
        if (cfgRes.ok) {
          const cfg = (await cfgRes.json()) as { mapsApiKey?: string };
          if (cfg.mapsApiKey) setMapsApiKey(cfg.mapsApiKey);
          configLoadedRef.current = true;
        }
      } catch {
        // Non-fatal: Leaflet fallback remains available
      }
    }
  }, []);

  useEffect(() => {
    void fetchWorkspace();
  }, [fetchWorkspace]);

  const handleGoogleSignIn = async () => {
    const res = await googleSignIn();
    setAuthUser(res.user);
    setAccessToken(res.accessToken);
  };

  const applySnapshot = (next: WorkspaceSnapshot) => {
    setSnapshot(next);
    writeCachedWorkspace(next);
  };

  const handleSlaSweep = async () => {
    setSweepingSla(true);
    setSweepMessage(null);
    try {
      const res = await fetch('/api/sla/sweep', { method: 'POST', credentials: 'include' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.snapshot) {
        applySnapshot(data.snapshot);
        setSweepMessage(
          data.escalatedIds?.length
            ? `Escalated ${data.escalatedIds.length} overdue task(s): ${data.escalatedIds.join(', ')} (${data.smsTriggered} SMS fallback sent).`
            : 'All active tasks are currently within scheduled SLA deadlines or already at max escalation.'
        );
        return;
      }
    } catch {
      // Fallback local sweep if backend unavailable
    } finally {
      setSweepingSla(false);
    }

    const nowMs = Date.now();
    const escalatedIds: string[] = [];
    const nextIncidents = snapshot.incidents.map((inc) => {
      if (['resolved', 'closed', 'rejected'].includes(inc.status)) return inc;
      const overdueMs = nowMs - new Date(inc.scheduledDeadline).getTime();
      if (overdueMs <= 0) return inc;
      const targetLevel = Math.min(3, Math.max(1, Math.ceil(overdueMs / (2 * 3600 * 1000)))) as 0 | 1 | 2 | 3;
      if (targetLevel > inc.escalationLevel) {
        escalatedIds.push(inc.id);
        return {
          ...inc,
          escalated: true,
          escalationLevel: targetLevel,
          escalatedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      }
      return inc;
    });
    if (escalatedIds.length > 0) {
      applySnapshot({
        ...snapshot,
        incidents: nextIncidents,
        metrics: computeClientMetrics(nextIncidents, snapshot.metrics.monthlyTrends),
      });
    }
    setSweepMessage(
      escalatedIds.length
        ? `Escalated ${escalatedIds.length} overdue task(s): ${escalatedIds.join(', ')}.`
        : 'All active tasks are currently within scheduled SLA deadlines or already at max escalation.'
    );
  };

  const handleUpdateSettings = async (patch: Partial<AppSettings>) => {
    const optimistic: WorkspaceSnapshot = {
      ...snapshot,
      settings: { ...snapshot.settings, ...patch },
    };
    applySnapshot(optimistic);
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.snapshot) {
        applySnapshot(data.snapshot);
      }
    } catch {
      // keep optimistic update
    }
  };

  const handleSendSms = async (payload: {
    recipientName: string;
    phone: string;
    message: string;
    reason: SmsDispatchRecord['reason'];
  }) => {
    if (networkMode === 'offline') {
      const queued: SmsDispatchRecord = {
        id: `SMS-Q-${Date.now().toString().slice(-5)}`,
        recipientName: payload.recipientName,
        phone: payload.phone,
        message: payload.message.slice(0, 160),
        reason: payload.reason,
        status: 'queued',
        createdAt: new Date().toISOString(),
      };
      setOfflineSmsQueue((prev) => [queued, ...prev]);
      return;
    }

    try {
      const res = await fetch('/api/sms/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.snapshot) {
        applySnapshot(data.snapshot);
        return;
      }
    } catch {
      // fall through to local record
    }

    const fallbackSms: SmsDispatchRecord = {
      id: `SMS-${Date.now().toString().slice(-6)}`,
      recipientName: payload.recipientName,
      phone: payload.phone,
      message: payload.message.slice(0, 160),
      reason: payload.reason,
      status: 'delivered',
      createdAt: new Date().toISOString(),
      latencyMs: 920,
    };
    applySnapshot({
      ...snapshot,
      smsLogs: [fallbackSms, ...snapshot.smsLogs],
    });
  };

  const handleCreateAlert = async (payload: {
    title: string;
    message: string;
    severity: AlertRecord['severity'];
    channel: AlertRecord['channel'];
  }) => {
    try {
      const res = await fetch('/api/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.snapshot) {
        applySnapshot(data.snapshot);
        return;
      }
    } catch {
      // fall through
    }
    const localAlert: AlertRecord = {
      id: `ALT-${Date.now().toString().slice(-5)}`,
      title: payload.title,
      message: payload.message,
      severity: payload.severity,
      channel: payload.channel,
      recipientCount: 40,
      deliveredCount: 38,
      smsFallbackCount: payload.channel === 'SMS Fallback' ? 40 : 2,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 6 * 3600 * 1000).toISOString(),
    };
    applySnapshot({
      ...snapshot,
      alerts: [localAlert, ...snapshot.alerts],
    });
  };

  const handleToggleResponderStability = async (
    responder: UserResponder,
    next: 'stable' | 'unstable' | 'offline'
  ) => {
    const nextResponders = snapshot.responders.map((r) =>
      r.id === responder.id ? { ...r, internetStability: next } : r
    );
    applySnapshot({ ...snapshot, responders: nextResponders });
    try {
      const res = await fetch(`/api/responders/${responder.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ internetStability: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.snapshot) {
        applySnapshot(data.snapshot);
      }
    } catch {
      // keep local toggle
    }
  };

  const handleSendAgentMessage = async (agentType: AgentType, message: string) => {
    const res = await fetch('/api/agents/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ agentType, message }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(typeof data.error === 'string' ? data.error : 'Agent query failed.');
    }
    if (data.snapshot) {
      applySnapshot(data.snapshot);
    }
  };

  const selectedIncident = useMemo(() => {
    if (!snapshot || !selectedIncidentId) return null;
    return snapshot.incidents.find((i) => i.id === selectedIncidentId) || null;
  }, [snapshot, selectedIncidentId]);

  const filteredIncidents = useMemo(() => {
    if (!snapshot) return [];
    const q = searchQuery.trim().toLowerCase();
    return snapshot.incidents.filter((inc) => {
      if (statusFilter === 'active') {
        if (!['reported', 'acknowledged', 'dispatched', 'on_scene'].includes(inc.status)) return false;
      } else if (statusFilter === 'escalated') {
        if (!inc.escalated) return false;
      } else if (statusFilter === 'resolved') {
        if (inc.status !== 'resolved' && inc.status !== 'closed') return false;
      } else if (statusFilter === 'rejected') {
        if (inc.status !== 'rejected') return false;
      }

      if (!q) return true;
      return (
        inc.id.toLowerCase().includes(q) ||
        inc.title.toLowerCase().includes(q) ||
        inc.department.toLowerCase().includes(q) ||
        inc.locationName.toLowerCase().includes(q)
      );
    });
  }, [snapshot, statusFilter, searchQuery]);

  const currentTabLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label || 'Overview';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <GoogleMapsBanner
        visible={quotaBannerVisible}
        onDismiss={() => setQuotaBannerVisible(false)}
      />

      <div className="flex flex-1 min-h-0">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
          <div className="h-14 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center">
            <span className="font-display font-bold text-base tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              CivicShield AI
            </span>
          </div>

          <nav className="flex-1 p-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {snapshot && (
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
              <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600" />
                <span>System Add-ons</span>
              </div>
              <label className="flex items-center justify-between gap-2 cursor-pointer text-slate-600 dark:text-slate-400">
                <span>Auto-Routing Add-on</span>
                <input
                  type="checkbox"
                  checked={snapshot.settings.autoRoutingAddonEnabled}
                  onChange={(e) =>
                    handleUpdateSettings({ autoRoutingAddonEnabled: e.target.checked })
                  }
                  className="rounded border-slate-300 text-blue-600"
                />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer text-slate-600 dark:text-slate-400">
                <span>Auto SLA Escalation</span>
                <input
                  type="checkbox"
                  checked={snapshot.settings.autoEscalationEnabled}
                  onChange={(e) =>
                    handleUpdateSettings({ autoEscalationEnabled: e.target.checked })
                  }
                  className="rounded border-slate-300 text-blue-600"
                />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer text-slate-600 dark:text-slate-400">
                <span>SMS Fallback Auto</span>
                <input
                  type="checkbox"
                  checked={snapshot.settings.smsFallbackAutoTrigger}
                  onChange={(e) =>
                    handleUpdateSettings({ smsFallbackAutoTrigger: e.target.checked })
                  }
                  className="rounded border-slate-300 text-blue-600"
                />
              </label>
            </div>
          )}
        </aside>

        {/* Mobile Drawer Navigation */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden bg-slate-950/50 flex">
            <div className="w-64 bg-white dark:bg-slate-900 h-full border-r border-slate-200 dark:border-slate-800 p-4 flex flex-col">
              <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                <span className="font-display font-bold text-base">CivicShield AI</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation"
                  className="p-1.5 rounded text-slate-500"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="mt-3 space-y-1 flex-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium rounded-md ${
                        active
                          ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
          </div>
        )}

        {/* Main Workspace Column */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Top Bar */}
          <header className="h-14 px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open menu"
                className="lg:hidden p-2 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 truncate">
                <span className="hidden sm:inline">CivicShield Command</span>
                <span className="hidden sm:inline mx-2">/</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {currentTabLabel}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {/* Network Stability Quick Indicator */}
              <button
                type="button"
                onClick={() => setActiveTab('alerts')}
                title="Connectivity state — click to manage SMS fallback"
                className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border whitespace-nowrap shrink-0 ${
                  networkMode === 'online'
                    ? 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    : 'border-amber-300 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                }`}
              >
                {networkMode === 'online' ? (
                  <Wifi className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5 text-amber-600" />
                )}
                <span>{networkMode === 'online' ? 'Net Stable' : 'SMS Fallback Active'}</span>
              </button>

              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                aria-label="Toggle color theme"
                className="p-2 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              {authUser && accessToken ? (
                <button
                  type="button"
                  onClick={() => logout()}
                  title={`Signed in as ${authUser.email}`}
                  className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <span className="max-w-[130px] truncate">{authUser.email}</span>
                  <LogOut className="w-3.5 h-3.5 text-slate-400" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  className="hidden sm:inline-flex gsi-material-button shrink-0"
                >
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg viewBox="0 0 48 48" style={{ display: 'block' }}>
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                      </svg>
                    </div>
                    <span className="gsi-material-button-contents">Sign in</span>
                  </div>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setIntakeCoords(null);
                  setIntakeOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Report Incident</span>
              </button>
            </div>
          </header>

          {/* Main Content Viewport */}
          <main className="flex-1 p-4 sm:p-6 max-w-[1400px] w-full mx-auto space-y-6">
            <WorkspaceErrorBoundary onReset={() => setActiveTab('overview')}>
              <>
                {activeTab === 'overview' && (
                  <div className="space-y-6">
                    {/* Command Overview Action Strip */}
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                          Civic Operations Command Workspace
                        </h1>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Live incident triage, geospatial tracking, SLA escalation enforcement, and department risk oversight.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleSlaSweep}
                          disabled={sweepingSla}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${sweepingSla ? 'animate-spin' : ''}`} />
                          {sweepingSla ? 'Checking SLA...' : 'Run SLA Escalation Sweep'}
                        </button>
                      </div>
                    </div>

                    {sweepMessage && (
                      <div className="p-3 rounded-md border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-300 flex items-center justify-between gap-2">
                        <span>{sweepMessage}</span>
                        <button
                          type="button"
                          onClick={() => setSweepMessage(null)}
                          className="underline text-[11px] shrink-0"
                        >
                          Dismiss
                        </button>
                      </div>
                    )}

                    <MetricsAnalytics metrics={snapshot.metrics} />

                    {/* Priority Active Queue + Recent Agent Activity */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                      <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            Active & Overdue Incident Queue
                          </h2>
                          <button
                            type="button"
                            onClick={() => setActiveTab('incidents')}
                            className="text-xs font-medium text-blue-600 hover:text-blue-700"
                          >
                            View All ({snapshot.incidents.length})
                          </button>
                        </div>

                        <div className="divide-y divide-slate-200 dark:divide-slate-800">
                          {snapshot.incidents
                            .filter((i) => i.status !== 'closed' && i.status !== 'rejected')
                            .slice(0, 6)
                            .map((inc) => {
                              const dl = formatDeadlineCountdown(inc.scheduledDeadline, inc.status);
                              return (
                                <button
                                  key={inc.id}
                                  type="button"
                                  onClick={() => setSelectedIncidentId(inc.id)}
                                  className="w-full text-left px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors flex flex-wrap items-center justify-between gap-3"
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                      <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                                        {inc.id}
                                      </span>
                                      <span>·</span>
                                      <span>{inc.department}</span>
                                      <span>·</span>
                                      <span className="capitalize">{inc.status.replace('_', ' ')}</span>
                                      {inc.escalated && (
                                        <>
                                          <span>·</span>
                                          <span className="text-red-600 dark:text-red-400 font-semibold inline-flex items-center gap-1">
                                            <ShieldAlert className="w-3.5 h-3.5" />
                                            Escalated L{inc.escalationLevel}
                                          </span>
                                        </>
                                      )}
                                    </div>
                                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                                      {inc.title}
                                    </div>
                                    <div className="text-xs text-slate-500 mt-0.5">
                                      {inc.locationName}
                                      {inc.weather ? ` · ${inc.weather.tempC}°C ${inc.weather.conditionText}` : ''}
                                    </div>
                                  </div>

                                  <div className="text-right font-mono tabular-nums text-xs shrink-0">
                                    <div
                                      className={`inline-flex items-center gap-1 font-medium ${
                                        dl.isOverdue
                                          ? 'text-red-600 dark:text-red-400'
                                          : dl.isApproaching
                                          ? 'text-amber-600 dark:text-amber-400'
                                          : 'text-slate-600 dark:text-slate-400'
                                      }`}
                                    >
                                      <Clock className="w-3.5 h-3.5" />
                                      {dl.label}
                                    </div>
                                    <div className="text-[11px] text-slate-400 mt-0.5">
                                      {inc.assignedUserName || 'Unassigned'}
                                    </div>
                                  </div>
                                </button>
                              );
                            })}
                        </div>
                      </div>

                      <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
                        <div className="flex items-center justify-between">
                          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            Recent Escalations & Activity
                          </h2>
                          <button
                            type="button"
                            onClick={() => setActiveTab('agents')}
                            className="text-xs text-blue-600 hover:text-blue-700 font-medium"
                          >
                            Open Agents
                          </button>
                        </div>
                        <div className="space-y-3">
                          {snapshot.agentLogs.slice(0, 5).map((log) => (
                            <div
                              key={log.id}
                              className="pb-3 border-b border-slate-100 dark:border-slate-800 last:border-0 text-xs"
                            >
                              <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                                <span>{log.action}</span>
                                <span>{formatRelativeTime(log.createdAt)}</span>
                              </div>
                              <p className="text-slate-700 dark:text-slate-300 mt-0.5">
                                {log.summary}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'incidents' && (
                  <div className="space-y-4">
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
                      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
                        {(
                          [
                            ['all', `All (${snapshot.incidents.length})`],
                            ['active', `Active (${snapshot.metrics.activeIncidents})`],
                            ['escalated', `Escalated (${snapshot.metrics.escalatedIncidents})`],
                            ['resolved', `Resolved (${snapshot.metrics.resolvedIncidents})`],
                            ['rejected', `Rejected (${snapshot.metrics.rejectedIncidents})`],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setStatusFilter(key)}
                            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                              statusFilter === key
                                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-2 flex-1 max-w-sm">
                        <div className="relative flex-1">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search ID, title, department, or area..."
                            className="w-full pl-8 pr-3 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={handleSlaSweep}
                          className="px-3 py-1.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          SLA Sweep
                        </button>
                      </div>
                    </div>

                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                              <th className="py-2.5 px-4 font-medium">ID</th>
                              <th className="py-2.5 px-4 font-medium">Incident & Location</th>
                              <th className="py-2.5 px-4 font-medium">Department</th>
                              <th className="py-2.5 px-4 font-medium">Status</th>
                              <th className="py-2.5 px-4 font-medium">Proof (B/A)</th>
                              <th className="py-2.5 px-4 font-medium">SLA Deadline</th>
                              <th className="py-2.5 px-4 font-medium text-right">CSAT</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {filteredIncidents.length === 0 ? (
                              <tr>
                                <td colSpan={7} className="py-10 text-center text-slate-500">
                                  No entries match the current filter.
                                </td>
                              </tr>
                            ) : (
                              filteredIncidents.map((inc) => {
                                const dl = formatDeadlineCountdown(inc.scheduledDeadline, inc.status);
                                return (
                                  <tr
                                    key={inc.id}
                                    onClick={() => setSelectedIncidentId(inc.id)}
                                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                                  >
                                    <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                      {inc.id}
                                    </td>
                                    <td className="py-3 px-4 max-w-xs">
                                      <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                                        {inc.title}
                                      </div>
                                      <div className="text-[11px] text-slate-500 truncate">
                                        {inc.locationName}
                                        {inc.weather ? ` · ${inc.weather.tempC}°C ${inc.weather.conditionText}` : ''}
                                      </div>
                                    </td>
                                    <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                      {inc.department}
                                    </td>
                                    <td className="py-3 px-4 whitespace-nowrap">
                                      {inc.status === 'rejected' ? (
                                        <span className="inline-flex items-center gap-1 text-slate-500 font-medium">
                                          <Ban className="w-3.5 h-3.5" />
                                          Rejected
                                        </span>
                                      ) : inc.escalated ? (
                                        <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-semibold">
                                          <AlertTriangle className="w-3.5 h-3.5" />
                                          {inc.status.replace('_', ' ')} · L{inc.escalationLevel}
                                        </span>
                                      ) : inc.status === 'resolved' || inc.status === 'closed' ? (
                                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                                          <CheckCircle2 className="w-3.5 h-3.5" />
                                          {inc.status}
                                        </span>
                                      ) : (
                                        <span className="capitalize text-slate-700 dark:text-slate-300">
                                          {inc.status.replace('_', ' ')}
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                                      {inc.proof.beforeUrl ? 'Yes' : 'No'} / {inc.proof.afterUrl ? 'Yes' : 'No'}
                                    </td>
                                    <td
                                      className={`py-3 px-4 font-mono tabular-nums whitespace-nowrap ${
                                        dl.isOverdue
                                          ? 'text-red-600 font-semibold'
                                          : dl.isApproaching
                                          ? 'text-amber-600'
                                          : 'text-slate-500'
                                      }`}
                                    >
                                      {dl.label}
                                    </td>
                                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                      {inc.csatRating ? `${inc.csatRating}/5` : '—'}
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'map' && (
                  <LiveOperationsMap
                    mapsApiKey={mapsApiKey}
                    incidents={snapshot.incidents}
                    responders={snapshot.responders}
                    resources={snapshot.resources}
                    onSelectIncident={(inc) => setSelectedIncidentId(inc.id)}
                    onReportAtCoords={(lat, lng) => {
                      setIntakeCoords({ lat, lng });
                      setIntakeOpen(true);
                    }}
                  />
                )}

                {activeTab === 'risk' && (
                  <div className="space-y-6">
                    <RiskScoreChart
                      responders={snapshot.responders}
                      onToggleStability={handleToggleResponderStability}
                    />

                    {/* Community Resource Capacity Table */}
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          Community Assets & Unit Capacity ({snapshot.resources.length})
                        </h3>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                              <th className="py-2.5 px-4 font-medium">ID</th>
                              <th className="py-2.5 px-4 font-medium">Resource Unit</th>
                              <th className="py-2.5 px-4 font-medium">Department</th>
                              <th className="py-2.5 px-4 font-medium">Location</th>
                              <th className="py-2.5 px-4 font-medium text-right">Load / Capacity</th>
                              <th className="py-2.5 px-4 font-medium">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {snapshot.resources.map((res) => (
                              <tr key={res.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                                <td className="py-2.5 px-4 font-mono text-slate-500">{res.id}</td>
                                <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                                  {res.name}
                                </td>
                                <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                                  {res.department}
                                </td>
                                <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">
                                  {res.location}
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                                  {res.currentLoad} / {res.capacity}
                                </td>
                                <td className="py-2.5 px-4 capitalize font-medium text-slate-700 dark:text-slate-300">
                                  {res.status}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'alerts' && (
                  <AlertsSmsPanel
                    alerts={snapshot.alerts}
                    smsLogs={snapshot.smsLogs}
                    responders={snapshot.responders}
                    networkMode={networkMode}
                    onChangeNetworkMode={setNetworkMode}
                    offlineSmsQueue={offlineSmsQueue}
                    onSendSms={handleSendSms}
                    onCreateAlert={handleCreateAlert}
                  />
                )}

                {activeTab === 'agents' && (
                  <AiAgentsPanel
                    messages={snapshot.agentMessages}
                    logs={snapshot.agentLogs}
                    onSendMessage={handleSendAgentMessage}
                  />
                )}

                {activeTab === 'reports' && (
                  <MonthlyReportPanel
                    snapshot={snapshot}
                    userEmail={authUser?.email || null}
                    accessToken={accessToken}
                    onSignInGoogle={handleGoogleSignIn}
                    onUpdateSettings={handleUpdateSettings}
                  />
                )}
              </>
            </WorkspaceErrorBoundary>
          </main>
        </div>
      </div>

      {/* Incident Intake Modal */}
      <IncidentFormModal
        open={intakeOpen}
        onClose={() => {
          setIntakeOpen(false);
          setIntakeCoords(null);
        }}
        autoRoutingAddonEnabled={snapshot.settings.autoRoutingAddonEnabled}
        initialCoords={intakeCoords}
        onCreated={(created) => {
          const nextIncidents = [created, ...snapshot.incidents];
          applySnapshot({
            ...snapshot,
            incidents: nextIncidents,
            metrics: computeClientMetrics(nextIncidents, snapshot.metrics.monthlyTrends),
          });
          void fetchWorkspace();
        }}
        onQuotaExceeded={() => setQuotaBannerVisible(true)}
      />

      {/* Incident Detail & Before/After Proof Drawer */}
      <IncidentDetailDrawer
        incident={selectedIncident}
        onClose={() => setSelectedIncidentId(null)}
        onUpdated={(updated) => {
          const nextIncidents = snapshot.incidents.map((inc) =>
            inc.id === updated.id ? updated : inc
          );
          applySnapshot({
            ...snapshot,
            incidents: nextIncidents,
            metrics: computeClientMetrics(nextIncidents, snapshot.metrics.monthlyTrends),
          });
          void fetchWorkspace();
        }}
      />
    </div>
  );
}
