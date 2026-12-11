import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { WorkspaceSnapshot } from '../types/civic';

export interface GeneratedMonthlyPdf {
  filename: string;
  bytes: Uint8Array;
  blob: Blob;
  summaryText: string;
}

export function generateMonthlySummaryPdf(
  snapshot: WorkspaceSnapshot,
  selectedMonth: string
): GeneratedMonthlyPdf {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const { metrics, responders, incidents, smsLogs } = snapshot;

  const monthLabel = selectedMonth || new Date().toISOString().slice(0, 7);
  const generatedAt = new Date().toLocaleString();

  // Header band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 595, 86, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('CivicShield AI — Monthly Operations Summary', 40, 38);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(203, 213, 225);
  doc.text(`Reporting Period: ${monthLabel}   |   Generated: ${generatedAt}`, 40, 58);

  // Executive KPI Grid
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('1. Executive Performance Metrics', 40, 118);

  autoTable(doc, {
    startY: 128,
    head: [['Metric', 'Value', 'Operational Benchmark / Context']],
    body: [
      ['Total Submitted Entries', String(metrics.totalIncidents), `${metrics.activeIncidents} active, ${metrics.resolvedIncidents} resolved`],
      ['Triage & Routing Accuracy', `${metrics.triageAccuracyPct}%`, 'Auto-routing add-on alignment with final department'],
      ['Mean Resolution Time', `${metrics.meanResolutionHours} hrs`, 'Elapsed average from report creation to resolution'],
      ['Customer Satisfaction (CSAT)', `${metrics.avgCsatScore} / 5.0`, `Based on ${metrics.csatResponseCount} verified post-service ratings`],
      ['SLA Escalations Triggered', String(metrics.escalatedIncidents), 'Tasks exceeding scheduled deadlines'],
      ['Rejected / Duplicate Entries', String(metrics.rejectedIncidents), 'Suppressed via proximity + text similarity gate'],
      ['SMS Fallback Dispatches', String(smsLogs.length), 'Offline & unstable-network fallback deliveries'],
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 9, textColor: [30, 41, 59] },
    margin: { left: 40, right: 40 },
  });

  const afterKpiY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 290;

  // Department Breakdown Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('2. Department Routing & SLA Breakdown', 40, afterKpiY + 26);

  autoTable(doc, {
    startY: afterKpiY + 36,
    head: [['Department', 'Total', 'Resolved', 'Escalated', 'Triage Acc.', 'Avg Res (h)']],
    body: metrics.departmentBreakdown.map((d) => [
      d.department,
      String(d.total),
      String(d.resolved),
      String(d.escalated),
      `${d.triageAccuracyPct}%`,
      d.avgResolutionHours > 0 ? `${d.avgResolutionHours}h` : '—',
    ]),
    theme: 'striped',
    headStyles: { fillColor: [29, 78, 216], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    margin: { left: 40, right: 40 },
  });

  const afterDeptY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 480;

  // Responder Risk Score Table
  if (afterDeptY > 640) doc.addPage();
  const riskStartY = afterDeptY > 640 ? 50 : afterDeptY + 26;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('3. Responder Risk Scores & Task Completion', 40, riskStartY);

  autoTable(doc, {
    startY: riskStartY + 10,
    head: [['Responder', 'Department', 'Completion Rate', 'On-Time', 'Overdue', 'Risk Score']],
    body: responders.map((r) => {
      const rate = r.tasksAssigned ? Math.round((r.tasksCompleted / r.tasksAssigned) * 100) : 100;
      return [
        r.name,
        r.department,
        `${rate}% (${r.tasksCompleted}/${r.tasksAssigned})`,
        String(r.tasksOnTime),
        String(r.tasksOverdue),
        `${r.riskScore} / 100`,
      ];
    }),
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    margin: { left: 40, right: 40 },
  });

  const afterRiskY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 680;
  if (afterRiskY > 650) doc.addPage();
  const incStartY = afterRiskY > 650 ? 50 : afterRiskY + 26;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('4. Recent Incident & Proof Audit Log', 40, incStartY);

  autoTable(doc, {
    startY: incStartY + 10,
    head: [['ID', 'Title', 'Status', 'Department', 'Proof (B/A)', 'CSAT']],
    body: incidents.slice(0, 12).map((i) => [
      i.id,
      i.title.slice(0, 40),
      i.escalated ? `${i.status} (L${i.escalationLevel})` : i.status,
      i.department,
      `${i.proof.beforeUrl ? 'Y' : 'N'} / ${i.proof.afterUrl ? 'Y' : 'N'}`,
      i.csatRating ? `${i.csatRating}/5` : '—',
    ]),
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    margin: { left: 40, right: 40 },
  });

  const arrayBuffer = doc.output('arraybuffer');
  const bytes = new Uint8Array(arrayBuffer);
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const filename = `CivicShield_Monthly_Summary_${monthLabel}.pdf`;

  const summaryText = [
    `CivicShield AI — Monthly Operations Summary (${monthLabel})`,
    '',
    `• Total Entries: ${metrics.totalIncidents} (${metrics.activeIncidents} active, ${metrics.resolvedIncidents} resolved, ${metrics.rejectedIncidents} rejected duplicates)`,
    `• Triage Accuracy: ${metrics.triageAccuracyPct}%`,
    `• Mean Resolution Time: ${metrics.meanResolutionHours} hours`,
    `• Customer Satisfaction (CSAT): ${metrics.avgCsatScore} / 5.0 (${metrics.csatResponseCount} ratings)`,
    `• SLA Escalations: ${metrics.escalatedIncidents} | SMS Fallbacks Delivered: ${smsLogs.length}`,
    '',
    'The complete PDF audit report is attached to this email.',
  ].join('\n');

  return { filename, bytes, blob, summaryText };
}
