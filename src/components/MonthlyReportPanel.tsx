import { useState } from 'react';
import { CheckCircle2, Download, FileText, Mail, Send } from 'lucide-react';
import type { AppSettings, WorkspaceSnapshot } from '../types/civic';
import { generateMonthlySummaryPdf } from '../lib/pdfGenerator';
import { sendGmailWithPdfAttachment } from '../lib/firebaseAuth';

interface MonthlyReportPanelProps {
  snapshot: WorkspaceSnapshot;
  userEmail: string | null;
  accessToken: string | null;
  onSignInGoogle: () => Promise<void>;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
}

export function MonthlyReportPanel({
  snapshot,
  userEmail,
  accessToken,
  onSignInGoogle,
  onUpdateSettings,
}: MonthlyReportPanelProps) {
  const [selectedMonth, setSelectedMonth] = useState<string>(new Date().toISOString().slice(0, 7));
  const [recipientEmail, setRecipientEmail] = useState<string>(
    userEmail || snapshot.settings.recipientEmail || 'kvinay212005@gmail.com'
  );
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendSuccess, setSendSuccess] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  const handleDownloadPdf = () => {
    const pdf = generateMonthlySummaryPdf(snapshot, selectedMonth);
    const url = URL.createObjectURL(pdf.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = pdf.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmSendEmail = async () => {
    setSending(true);
    setSendError(null);
    setSendSuccess(null);
    try {
      let token = accessToken;
      if (!token) {
        await onSignInGoogle();
        setConfirmModalOpen(false);
        setSending(false);
        return;
      }

      const pdf = generateMonthlySummaryPdf(snapshot, selectedMonth);
      const result = await sendGmailWithPdfAttachment({
        accessToken: token,
        toEmail: recipientEmail.trim(),
        subject: `CivicShield AI — Monthly Operations Summary (${selectedMonth})`,
        bodyText: pdf.summaryText,
        pdfFilename: pdf.filename,
        pdfBytes: pdf.bytes,
      });

      setSendSuccess(`Monthly PDF report sent to ${recipientEmail} (Gmail Message ID: ${result.id}).`);
      setConfirmModalOpen(false);
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Failed to send Gmail message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Monthly Summary PDF Reports & Automated Email Delivery
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Generate formatted PDF audit reports covering triage accuracy, resolution time, CSAT, SLA escalations, and responder risk scores, and deliver directly via Gmail.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={() => {
                setSendError(null);
                setSendSuccess(null);
                setConfirmModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
            >
              <Mail className="w-3.5 h-3.5" />
              Email Monthly PDF
            </button>
          </div>
        </div>

        {sendSuccess && (
          <div className="p-3 rounded bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{sendSuccess}</span>
          </div>
        )}
        {sendError && (
          <div className="p-3 rounded bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {sendError}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Reporting Month
            </label>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Recipient Email Address
            </label>
            <input
              type="email"
              value={recipientEmail}
              onChange={(e) => setRecipientEmail(e.target.value)}
              onBlur={() => onUpdateSettings({ recipientEmail })}
              className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Automated Monthly Schedule
            </label>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 cursor-pointer flex-1">
                <input
                  type="checkbox"
                  checked={snapshot.settings.monthlyEmailAutoSend}
                  onChange={(e) => onUpdateSettings({ monthlyEmailAutoSend: e.target.checked })}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>Auto-send on day {snapshot.settings.monthlyEmailScheduleDay}</span>
              </label>
              <input
                type="number"
                min={1}
                max={28}
                value={snapshot.settings.monthlyEmailScheduleDay}
                onChange={(e) =>
                  onUpdateSettings({ monthlyEmailScheduleDay: Math.min(28, Math.max(1, Number(e.target.value))) })
                }
                aria-label="Monthly schedule day"
                className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 font-mono text-center"
              />
            </div>
          </div>
        </div>

        {/* Google Auth Status for Gmail Sending */}
        <div className="p-4 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs">
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              Gmail Delivery Connection
            </div>
            <div className="text-slate-500 dark:text-slate-400 mt-0.5">
              {accessToken && userEmail
                ? `Authenticated as ${userEmail}. Ready to transmit monthly PDF attachments directly via Gmail.`
                : 'Sign in with Google to authorize direct monthly PDF email delivery through your Gmail account.'}
            </div>
          </div>

          {!accessToken && (
            <button type="button" onClick={onSignInGoogle} className="gsi-material-button">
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
                <span className="gsi-material-button-contents">Sign in with Google</span>
              </div>
            </button>
          )}
        </div>
      </div>

      {/* Live Preview of Report Contents */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <FileText className="w-4 h-4 text-blue-600" />
          <span>PDF Summary Content Preview ({selectedMonth})</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs border-y border-slate-200 dark:border-slate-800 py-4">
          <div>
            <span className="text-slate-500 block">Entries Logged</span>
            <span className="font-mono tabular-nums font-semibold text-base text-slate-900 dark:text-slate-100">
              {snapshot.metrics.totalIncidents}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">Triage Accuracy</span>
            <span className="font-mono tabular-nums font-semibold text-base text-emerald-700 dark:text-emerald-400">
              {snapshot.metrics.triageAccuracyPct}%
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">Avg Resolution</span>
            <span className="font-mono tabular-nums font-semibold text-base text-slate-900 dark:text-slate-100">
              {snapshot.metrics.meanResolutionHours}h
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">CSAT Score</span>
            <span className="font-mono tabular-nums font-semibold text-base text-slate-900 dark:text-slate-100">
              {snapshot.metrics.avgCsatScore.toFixed(2)} / 5.0
            </span>
          </div>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          Includes full tables for Department Routing Breakdown, User Risk Scores & Task Completion Rates, and Incident Before/After Proof Audit Ledger.
        </p>
      </div>

      {/* Explicit Confirmation Modal before sending email via Gmail */}
      {confirmModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg max-w-md w-full p-5 space-y-4 shadow-xl">
            <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Confirm Email Delivery
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {accessToken
                ? `Send the generated monthly summary PDF report (${selectedMonth}) via Gmail to ${recipientEmail}?`
                : 'You need to sign in with Google first so CivicShield AI can send the monthly PDF report via your Gmail account.'}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModalOpen(false)}
                className="px-3.5 py-1.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={handleConfirmSendEmail}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                {sending ? 'Sending...' : accessToken ? 'Confirm & Send Email' : 'Sign in with Google'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
