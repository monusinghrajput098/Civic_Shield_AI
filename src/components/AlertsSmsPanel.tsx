import { useState, type FormEvent } from 'react';
import { Bell, MessageSquare, Send, Smartphone, Wifi, WifiOff } from 'lucide-react';
import type { AlertRecord, SmsDispatchRecord, UserResponder } from '../types/civic';
import { formatRelativeTime } from '../lib/geoUtils';

interface AlertsSmsPanelProps {
  alerts: AlertRecord[];
  smsLogs: SmsDispatchRecord[];
  responders: UserResponder[];
  networkMode: 'online' | 'unstable' | 'offline';
  onChangeNetworkMode: (mode: 'online' | 'unstable' | 'offline') => void;
  offlineSmsQueue: SmsDispatchRecord[];
  onSendSms: (payload: {
    recipientName: string;
    phone: string;
    message: string;
    reason: SmsDispatchRecord['reason'];
  }) => Promise<void>;
  onCreateAlert: (payload: {
    title: string;
    message: string;
    severity: AlertRecord['severity'];
    channel: AlertRecord['channel'];
  }) => Promise<void>;
}

export function AlertsSmsPanel({
  alerts,
  smsLogs,
  responders,
  networkMode,
  onChangeNetworkMode,
  offlineSmsQueue,
  onSendSms,
  onCreateAlert,
}: AlertsSmsPanelProps) {
  const [alertTitle, setAlertTitle] = useState('');
  const [alertMessage, setAlertMessage] = useState('');
  const [alertSeverity, setAlertSeverity] = useState<AlertRecord['severity']>('high');
  const [alertChannel, setAlertChannel] = useState<AlertRecord['channel']>('Multi-Channel');
  const [postingAlert, setPostingAlert] = useState(false);

  const defaultRecipient = responders.find((r) => r.internetStability !== 'stable') || responders[0];
  const [smsRecipientId, setSmsRecipientId] = useState(defaultRecipient?.id || '');
  const [smsMessage, setSmsMessage] = useState('');
  const [smsReason, setSmsReason] = useState<SmsDispatchRecord['reason']>('unstable_internet');
  const [sendingSms, setSendingSms] = useState(false);

  const selectedResponder = responders.find((r) => r.id === smsRecipientId) || responders[0];

  const handleBroadcastAlert = async (e: FormEvent) => {
    e.preventDefault();
    if (!alertTitle.trim() || !alertMessage.trim()) return;
    setPostingAlert(true);
    try {
      await onCreateAlert({
        title: alertTitle.trim(),
        message: alertMessage.trim(),
        severity: alertSeverity,
        channel: alertChannel,
      });
      setAlertTitle('');
      setAlertMessage('');
    } finally {
      setPostingAlert(false);
    }
  };

  const handleDispatchSms = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedResponder || !smsMessage.trim()) return;
    setSendingSms(true);
    try {
      await onSendSms({
        recipientName: selectedResponder.name,
        phone: selectedResponder.phone,
        message: smsMessage.trim(),
        reason: smsReason,
      });
      setSmsMessage('');
    } finally {
      setSendingSms(false);
    }
  };

  const allSms = [...offlineSmsQueue, ...smsLogs];

  return (
    <div className="space-y-6">
      {/* Connectivity & SMS Fallback Control Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            {networkMode === 'online' ? (
              <Wifi className="w-4 h-4 text-emerald-600" />
            ) : (
              <WifiOff className="w-4 h-4 text-amber-600" />
            )}
            <span>SMS Fallback & Low-Connectivity Failover</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            When a user or field responder has unstable or offline internet, urgent task assignments and SLA escalations automatically route via compact 160-char SMS fallback.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
          {(
            [
              ['online', 'Stable Connection'],
              ['unstable', 'Simulate Unstable Net'],
              ['offline', 'Simulate Offline'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => onChangeNetworkMode(mode)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                networkMode === mode
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Broadcast Public / Responder Alert */}
        <div className="lg:col-span-6 space-y-4">
          <form
            onSubmit={handleBroadcastAlert}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Bell className="w-4 h-4 text-blue-600" />
              <span>Create Operational Alert</span>
            </div>

            <input
              type="text"
              required
              value={alertTitle}
              onChange={(e) => setAlertTitle(e.target.value)}
              placeholder="Alert headline (e.g., Feeder Road Detour — Hoodi Sector)"
              className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />

            <textarea
              rows={2}
              required
              value={alertMessage}
              onChange={(e) => setAlertMessage(e.target.value)}
              placeholder="Concise operational guidance for crews & residents..."
              className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />

            <div className="grid grid-cols-2 gap-3 text-xs">
              <select
                value={alertSeverity}
                onChange={(e) => setAlertSeverity(e.target.value as AlertRecord['severity'])}
                className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
              >
                <option value="critical">Severity: Critical</option>
                <option value="high">Severity: High</option>
                <option value="moderate">Severity: Moderate</option>
                <option value="advisory">Severity: Advisory</option>
              </select>

              <select
                value={alertChannel}
                onChange={(e) => setAlertChannel(e.target.value as AlertRecord['channel'])}
                className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
              >
                <option value="Multi-Channel">Multi-Channel (+SMS Fallback)</option>
                <option value="SMS Fallback">SMS Fallback Only</option>
                <option value="Push">Push Notification</option>
                <option value="Email">Email Dispatch</option>
              </select>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={postingAlert}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                {postingAlert ? 'Dispatching...' : 'Broadcast Alert'}
              </button>
            </div>
          </form>

          {/* Active Alert Feed */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
            <div className="px-5 py-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
              Active Alerts ({alerts.length})
            </div>
            {alerts.map((alt) => (
              <div key={alt.id} className="p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span
                    className={`font-semibold capitalize ${
                      alt.severity === 'critical'
                        ? 'text-red-600 dark:text-red-400'
                        : alt.severity === 'high'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {alt.severity} · {alt.channel}
                  </span>
                  <span className="font-mono text-slate-400">{formatRelativeTime(alt.createdAt)}</span>
                </div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{alt.title}</div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{alt.message}</p>
                <div className="text-[11px] font-mono text-slate-500 tabular-nums pt-0.5">
                  Delivered {alt.deliveredCount}/{alt.recipientCount} · SMS Fallbacks: {alt.smsFallbackCount}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Direct SMS Fallback Gateway & Delivery Log */}
        <div className="lg:col-span-6 space-y-4">
          <form
            onSubmit={handleDispatchSms}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Smartphone className="w-4 h-4 text-amber-600" />
              <span>Send SMS Fallback Alert</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Recipient Responder</label>
                <select
                  value={smsRecipientId}
                  onChange={(e) => setSmsRecipientId(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                >
                  {responders.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.internetStability})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Trigger Reason</label>
                <select
                  value={smsReason}
                  onChange={(e) => setSmsReason(e.target.value as SmsDispatchRecord['reason'])}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                >
                  <option value="unstable_internet">Unstable Internet Connection</option>
                  <option value="offline_device">Device Offline</option>
                  <option value="sla_escalation">SLA Deadline Escalation</option>
                  <option value="manual_fallback">Manual Operator Fallback</option>
                </select>
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                <span>Compact SMS Payload ({selectedResponder?.phone})</span>
                <span className="font-mono tabular-nums">{smsMessage.length}/160</span>
              </div>
              <textarea
                rows={2}
                maxLength={160}
                required
                value={smsMessage}
                onChange={(e) => setSmsMessage(e.target.value)}
                placeholder="Enter <=160 character SMS alert for offline/low-bandwidth delivery..."
                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={sendingSms}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-60"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                {sendingSms
                  ? 'Sending...'
                  : networkMode === 'offline'
                  ? 'Queue Offline SMS'
                  : 'Send SMS Fallback'}
              </button>
            </div>
          </form>

          {/* SMS Dispatch Ledger */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
            <div className="px-5 py-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                SMS Fallback Dispatch Log ({allSms.length})
              </span>
              {offlineSmsQueue.length > 0 && (
                <span className="text-xs font-mono text-amber-600">
                  {offlineSmsQueue.length} queued offline
                </span>
              )}
            </div>
            {allSms.map((sms) => (
              <div key={sms.id} className="p-4 space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {sms.recipientName}{' '}
                    <span className="font-mono text-slate-500 font-normal">({sms.phone})</span>
                  </span>
                  <span
                    className={`font-mono ${
                      sms.status === 'delivered' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-600'
                    }`}
                  >
                    {sms.status} {sms.latencyMs ? `· ${sms.latencyMs}ms` : ''}
                  </span>
                </div>
                <p className="text-xs font-mono text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 p-2 rounded border border-slate-200 dark:border-slate-800">
                  {sms.message}
                </p>
                <div className="text-[11px] text-slate-500 flex items-center justify-between">
                  <span>Reason: {sms.reason.replace('_', ' ')}</span>
                  <span className="font-mono">{formatRelativeTime(sms.createdAt)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
