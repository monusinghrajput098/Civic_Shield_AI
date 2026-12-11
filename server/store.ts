import fs from 'fs';
import path from 'path';
import type {
  AgentActivityLog,
  AgentMessage,
  AlertRecord,
  AppSettings,
  Department,
  DepartmentMetric,
  DuplicateMatch,
  IncidentPriority,
  IncidentRecord,
  IncidentStatus,
  MetricsSummary,
  MonthlyTrendPoint,
  ResourceAsset,
  SmsDispatchRecord,
  UserResponder,
  WorkspaceSnapshot,
} from '../src/types/civic.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'civicshield-data.json');

const ALL_DEPARTMENTS: Department[] = [
  'Fire & Hazmat',
  'Emergency Medical (EMS)',
  'Public Works & Utilities',
  'Traffic & Transit',
  'Law Enforcement',
  'Flood & Environmental',
];

function makeInspectionSvgDataUrl(
  label: string,
  sublabel: string,
  bg: string,
  accent: string,
  state: 'before' | 'after'
): string {
  const icon =
    state === 'before'
      ? `<path d="M54 38 L78 82 L30 82 Z" fill="none" stroke="${accent}" stroke-width="3.5" stroke-linejoin="round"/><line x1="54" y1="53" x2="54" y2="67" stroke="${accent}" stroke-width="3.5" stroke-linecap="round"/><circle cx="54" cy="74" r="2.2" fill="${accent}"/>`
      : `<circle cx="54" cy="60" r="22" fill="none" stroke="${accent}" stroke-width="3.5"/><path d="M44 60 L51 67 L66 52" fill="none" stroke="${accent}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
    <rect width="640" height="400" fill="${bg}"/>
    <g opacity="0.14" stroke="${accent}" stroke-width="1">
      <line x1="0" y1="80" x2="640" y2="80"/><line x1="0" y1="160" x2="640" y2="160"/>
      <line x1="0" y1="240" x2="640" y2="240"/><line x1="0" y1="320" x2="640" y2="320"/>
      <line x1="160" y1="0" x2="160" y2="400"/><line x1="320" y1="0" x2="320" y2="400"/>
      <line x1="480" y1="0" x2="480" y2="400"/>
    </g>
    <rect x="28" y="28" width="584" height="344" rx="12" fill="none" stroke="${accent}" stroke-opacity="0.35" stroke-width="1.5"/>
    <g transform="translate(266, 98)">${icon}</g>
    <text x="320" y="228" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="22" font-weight="700" fill="#F8FAFC">${label}</text>
    <text x="320" y="262" text-anchor="middle" font-family="monospace" font-size="14" fill="#CBD5E1">${sublabel}</text>
    <text x="320" y="330" text-anchor="middle" font-family="monospace" font-size="12" fill="${accent}">${state === 'before' ? 'PRE-DISPATCH FIELD CAPTURE' : 'POST-RESOLUTION VERIFICATION'}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 2)
  );
}

export function computeTextSimilarity(a: string, b: string): number {
  const setA = tokenize(a);
  const setB = tokenize(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : Math.round((intersection / union) * 100);
}

export interface PersistedState {
  incidents: IncidentRecord[];
  responders: UserResponder[];
  resources: ResourceAsset[];
  alerts: AlertRecord[];
  smsLogs: SmsDispatchRecord[];
  agentMessages: AgentMessage[];
  agentLogs: AgentActivityLog[];
  settings: AppSettings;
  historicalTrends: MonthlyTrendPoint[];
}

function hoursAgoIso(hours: number): string {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}

function hoursFromNowIso(hours: number): string {
  return new Date(Date.now() + hours * 3600 * 1000).toISOString();
}

function createInitialSeed(): PersistedState {
  const responders: UserResponder[] = [
    {
      id: 'usr-nithanth',
      name: 'Nithanth V',
      role: 'Operations Coordinator',
      department: 'Public Works & Utilities',
      email: 'nithanth.v@civicshield.org',
      phone: '+91-98450-11203',
      avatarInitials: 'NV',
      status: 'deployed',
      internetStability: 'stable',
      smsFallbackEnabled: true,
      lat: 13.0185,
      lng: 77.7115,
      tasksAssigned: 24,
      tasksCompleted: 23,
      tasksOnTime: 22,
      tasksOverdue: 1,
      escalationsTriggered: 1,
      avgResolutionHours: 2.1,
      avgCsat: 4.8,
      riskScore: 10,
      historyMonthly: [
        { month: '2026-07', completionRate: 92, riskScore: 16, tasksCompleted: 18 },
        { month: '2026-08', completionRate: 94, riskScore: 14, tasksCompleted: 20 },
        { month: '2026-09', completionRate: 95, riskScore: 12, tasksCompleted: 21 },
        { month: '2026-10', completionRate: 96, riskScore: 11, tasksCompleted: 22 },
        { month: '2026-11', completionRate: 96, riskScore: 10, tasksCompleted: 23 },
      ],
    },
    {
      id: 'usr-monu',
      name: 'Monu Kumar Singh',
      role: 'Field Hazmat Specialist',
      department: 'Fire & Hazmat',
      email: 'monu.singh@civicshield.org',
      phone: '+91-98450-22419',
      avatarInitials: 'MS',
      status: 'deployed',
      internetStability: 'unstable',
      smsFallbackEnabled: true,
      lat: 13.0092,
      lng: 77.6984,
      tasksAssigned: 21,
      tasksCompleted: 18,
      tasksOnTime: 16,
      tasksOverdue: 3,
      escalationsTriggered: 2,
      avgResolutionHours: 3.4,
      avgCsat: 4.4,
      riskScore: 24,
      historyMonthly: [
        { month: '2026-07', completionRate: 81, riskScore: 31, tasksCompleted: 14 },
        { month: '2026-08', completionRate: 84, riskScore: 28, tasksCompleted: 16 },
        { month: '2026-09', completionRate: 86, riskScore: 26, tasksCompleted: 17 },
        { month: '2026-10', completionRate: 85, riskScore: 27, tasksCompleted: 17 },
        { month: '2026-11', completionRate: 86, riskScore: 24, tasksCompleted: 18 },
      ],
    },
    {
      id: 'usr-naveen',
      name: 'Naveen A',
      role: 'EMS Triage Lead',
      department: 'Emergency Medical (EMS)',
      email: 'naveen.a@civicshield.org',
      phone: '+91-98450-33812',
      avatarInitials: 'NA',
      status: 'available',
      internetStability: 'stable',
      smsFallbackEnabled: true,
      lat: 13.0041,
      lng: 77.7212,
      tasksAssigned: 29,
      tasksCompleted: 28,
      tasksOnTime: 27,
      tasksOverdue: 1,
      escalationsTriggered: 0,
      avgResolutionHours: 1.4,
      avgCsat: 4.9,
      riskScore: 7,
      historyMonthly: [
        { month: '2026-07', completionRate: 93, riskScore: 12, tasksCompleted: 22 },
        { month: '2026-08', completionRate: 95, riskScore: 10, tasksCompleted: 24 },
        { month: '2026-09', completionRate: 96, riskScore: 9, tasksCompleted: 26 },
        { month: '2026-10', completionRate: 96, riskScore: 8, tasksCompleted: 27 },
        { month: '2026-11', completionRate: 97, riskScore: 7, tasksCompleted: 28 },
      ],
    },
    {
      id: 'usr-vinay',
      name: 'Vinay K',
      role: 'Traffic & Grid Officer',
      department: 'Traffic & Transit',
      email: 'kvinay212005@gmail.com',
      phone: '+91-98450-44905',
      avatarInitials: 'VK',
      status: 'deployed',
      internetStability: 'stable',
      smsFallbackEnabled: true,
      lat: 13.0148,
      lng: 77.7031,
      tasksAssigned: 19,
      tasksCompleted: 17,
      tasksOnTime: 16,
      tasksOverdue: 2,
      escalationsTriggered: 1,
      avgResolutionHours: 2.8,
      avgCsat: 4.6,
      riskScore: 17,
      historyMonthly: [
        { month: '2026-07', completionRate: 83, riskScore: 25, tasksCompleted: 13 },
        { month: '2026-08', completionRate: 86, riskScore: 22, tasksCompleted: 15 },
        { month: '2026-09', completionRate: 88, riskScore: 19, tasksCompleted: 16 },
        { month: '2026-10', completionRate: 89, riskScore: 18, tasksCompleted: 16 },
        { month: '2026-11', completionRate: 89, riskScore: 17, tasksCompleted: 17 },
      ],
    },
    {
      id: 'usr-meera',
      name: 'Meera Deshmukh',
      role: 'Stormwater & Flood Engineer',
      department: 'Flood & Environmental',
      email: 'meera.d@civicshield.org',
      phone: '+91-98450-55104',
      avatarInitials: 'MD',
      status: 'deployed',
      internetStability: 'offline',
      smsFallbackEnabled: true,
      lat: 12.9965,
      lng: 77.7168,
      tasksAssigned: 18,
      tasksCompleted: 12,
      tasksOnTime: 10,
      tasksOverdue: 5,
      escalationsTriggered: 4,
      avgResolutionHours: 5.9,
      avgCsat: 3.7,
      riskScore: 46,
      historyMonthly: [
        { month: '2026-07', completionRate: 78, riskScore: 34, tasksCompleted: 14 },
        { month: '2026-08', completionRate: 75, riskScore: 37, tasksCompleted: 13 },
        { month: '2026-09', completionRate: 71, riskScore: 41, tasksCompleted: 12 },
        { month: '2026-10', completionRate: 68, riskScore: 44, tasksCompleted: 12 },
        { month: '2026-11', completionRate: 67, riskScore: 46, tasksCompleted: 12 },
      ],
    },
    {
      id: 'usr-arjun',
      name: 'Arjun Nair',
      role: 'Patrol Supervisor',
      department: 'Law Enforcement',
      email: 'arjun.nair@civicshield.org',
      phone: '+91-98450-66320',
      avatarInitials: 'AN',
      status: 'available',
      internetStability: 'stable',
      smsFallbackEnabled: true,
      lat: 13.0221,
      lng: 77.6945,
      tasksAssigned: 22,
      tasksCompleted: 16,
      tasksOnTime: 14,
      tasksOverdue: 4,
      escalationsTriggered: 3,
      avgResolutionHours: 4.5,
      avgCsat: 4.0,
      riskScore: 34,
      historyMonthly: [
        { month: '2026-07', completionRate: 79, riskScore: 29, tasksCompleted: 15 },
        { month: '2026-08', completionRate: 77, riskScore: 31, tasksCompleted: 15 },
        { month: '2026-09', completionRate: 75, riskScore: 32, tasksCompleted: 16 },
        { month: '2026-10', completionRate: 74, riskScore: 33, tasksCompleted: 16 },
        { month: '2026-11', completionRate: 73, riskScore: 34, tasksCompleted: 16 },
      ],
    },
  ];

  const incidents: IncidentRecord[] = [
    {
      id: 'INC-2611-01',
      title: 'Stormwater Culvert Overflow Near Ekta Nagar Main Road',
      description:
        'Heavy runoff blocked the arterial stormwater grate, causing 35cm standing water across two lanes and threatening nearby low-voltage feeder pillars.',
      category: 'Flooding & Drainage',
      priority: 'critical',
      status: 'on_scene',
      department: 'Flood & Environmental',
      initialDepartment: 'Flood & Environmental',
      routedBy: 'auto-addon',
      routingConfidence: 95,
      routingRationale: 'Detected stormwater culvert overflow and standing water keywords.',
      triageAccurate: true,
      locationName: 'Ekta Nagar Main Rd, KR Puram',
      address: 'Ekta Nagar Main Road, Devasandra, KR Puram, Bengaluru 560036',
      plusCode: '2P96+CJ Bengaluru',
      lat: 13.0182,
      lng: 77.7118,
      weather: {
        tempC: 23.4,
        feelsLikeC: 24.8,
        conditionText: 'Moderate Rain',
        conditionType: 'RAIN',
        humidity: 86,
        windKph: 19,
        windCardinal: 'WSW',
        precipChance: 80,
        thunderstormChance: 35,
        observedAt: hoursAgoIso(1),
        source: 'estimated',
      },
      reporterName: 'Ramesh Gowda',
      reporterPhone: '+91-99001-77821',
      reporterEmail: 'ramesh.g@example.org',
      assignedUserId: 'usr-meera',
      assignedUserName: 'Meera Deshmukh',
      createdAt: hoursAgoIso(5.5),
      updatedAt: hoursAgoIso(0.5),
      scheduledDeadline: hoursAgoIso(1.5), // Already overdue to demonstrate SLA escalation!
      escalated: true,
      escalationLevel: 2,
      escalatedAt: hoursAgoIso(0.5),
      escalationNotes: 'Automated SLA breach sweep: exceeded 4h critical drainage target; SMS fallback sent to Meera Deshmukh (offline device).',
      proof: {
        beforeUrl: makeInspectionSvgDataUrl(
          'Culvert Grate Obstruction',
          'Water depth 35cm · Ekta Nagar Sector 4',
          '#1E293B',
          '#F59E0B',
          'before'
        ),
        beforeCaption: 'Standing water obscuring eastbound shoulder prior to pump deployment.',
        beforeUploadedAt: hoursAgoIso(5),
      },
    },
    {
      id: 'INC-2611-02',
      title: '11kV Distribution Transformer Arcing at Whitefield Signal',
      description:
        'Sparks and intermittent smoke reported from pole-mounted transformer box near pedestrian crossing. Traffic backed up 400m.',
      category: 'Electrical & Fire Hazard',
      priority: 'high',
      status: 'dispatched',
      department: 'Fire & Hazmat',
      initialDepartment: 'Fire & Hazmat',
      routedBy: 'auto-addon',
      routingConfidence: 93,
      routingRationale: 'Electrical arcing and smoke classified under Fire & Hazmat rapid containment.',
      triageAccurate: true,
      locationName: 'Hoodi Circle Junction',
      address: 'ITPL Main Rd, Hoodi Circle, Bengaluru 560048',
      plusCode: 'XMWR+8X Bengaluru',
      lat: 12.9968,
      lng: 77.7142,
      weather: {
        tempC: 24.1,
        feelsLikeC: 25.0,
        conditionText: 'Overcast',
        conditionType: 'CLOUDY',
        humidity: 74,
        windKph: 14,
        windCardinal: 'W',
        precipChance: 35,
        thunderstormChance: 10,
        observedAt: hoursAgoIso(0.8),
        source: 'estimated',
      },
      reporterName: 'Ananya Rao',
      reporterPhone: '+91-98802-44129',
      reporterEmail: 'ananya.rao@example.org',
      assignedUserId: 'usr-monu',
      assignedUserName: 'Monu Kumar Singh',
      createdAt: hoursAgoIso(2.2),
      updatedAt: hoursAgoIso(0.4),
      scheduledDeadline: hoursFromNowIso(3.8),
      escalated: false,
      escalationLevel: 0,
      proof: {
        beforeUrl: makeInspectionSvgDataUrl(
          '11kV Transformer Arcing',
          'Perimeter cordoned 25m · Hoodi Circle',
          '#1E293B',
          '#EF4444',
          'before'
        ),
        beforeCaption: 'Thermal flash spotted at secondary bushing.',
        beforeUploadedAt: hoursAgoIso(2),
      },
    },
    {
      id: 'INC-2611-03',
      title: 'Arterial Traffic Signal Controller Outage — KR Puram Hanging Bridge',
      description:
        'Four-way traffic signal controller went dark following voltage dip; manual intersection control required during peak flow.',
      category: 'Traffic Control',
      priority: 'high',
      status: 'resolved',
      department: 'Traffic & Transit',
      initialDepartment: 'Traffic & Transit',
      routedBy: 'auto-addon',
      routingConfidence: 96,
      routingRationale: 'Signal controller outage routed to Traffic & Transit.',
      triageAccurate: true,
      locationName: 'KR Puram Cable Bridge Approach',
      address: 'Old Madras Rd, KR Puram, Bengaluru 560036',
      plusCode: '2P2W+9R Bengaluru',
      lat: 13.0046,
      lng: 77.6948,
      weather: {
        tempC: 26.3,
        feelsLikeC: 27.1,
        conditionText: 'Partly Cloudy',
        conditionType: 'PARTLY_CLOUDY',
        humidity: 58,
        windKph: 11,
        windCardinal: 'NW',
        precipChance: 15,
        thunderstormChance: 0,
        observedAt: hoursAgoIso(12),
        source: 'estimated',
      },
      reporterName: 'Suresh Menon',
      reporterPhone: '+91-97410-91234',
      reporterEmail: 'suresh.m@example.org',
      assignedUserId: 'usr-vinay',
      assignedUserName: 'Vinay K',
      createdAt: hoursAgoIso(14),
      updatedAt: hoursAgoIso(11),
      scheduledDeadline: hoursAgoIso(8),
      resolvedAt: hoursAgoIso(11.3),
      escalated: false,
      escalationLevel: 0,
      proof: {
        beforeUrl: makeInspectionSvgDataUrl(
          'Signal Cabinet Dark',
          'Intersection offline · Old Madras Rd',
          '#0F172A',
          '#F59E0B',
          'before'
        ),
        beforeCaption: 'Primary controller relay tripped, zero signal output.',
        beforeUploadedAt: hoursAgoIso(13.8),
        afterUrl: makeInspectionSvgDataUrl(
          'Signal Relay Restored',
          'Full 4-phase cycle verified nominal',
          '#0F172A',
          '#10B981',
          'after'
        ),
        afterCaption: 'Backup UPS & phase controller replaced and tested.',
        afterUploadedAt: hoursAgoIso(11.3),
      },
      csatRating: 5,
      csatComment: 'Controller restored before evening rush; clear updates throughout.',
    },
    {
      id: 'INC-2611-04',
      title: 'Burst Potable Water Main — Ayyappa Nagar 3rd Cross',
      description:
        '300mm supply line rupture flooding residential street and reducing pressure across 140 households.',
      category: 'Water Utility',
      priority: 'medium',
      status: 'closed',
      department: 'Public Works & Utilities',
      initialDepartment: 'Public Works & Utilities',
      routedBy: 'auto-addon',
      routingConfidence: 92,
      routingRationale: 'Potable water main rupture assigned to Public Works & Utilities.',
      triageAccurate: true,
      locationName: 'Ayyappa Nagar 3rd Cross',
      address: '3rd Cross Rd, Ayyappa Nagar, KR Puram, Bengaluru 560036',
      lat: 13.0155,
      lng: 77.7064,
      weather: {
        tempC: 25.4,
        feelsLikeC: 26.0,
        conditionText: 'Clear',
        conditionType: 'CLEAR',
        humidity: 55,
        windKph: 9,
        windCardinal: 'E',
        precipChance: 5,
        thunderstormChance: 0,
        observedAt: hoursAgoIso(30),
        source: 'estimated',
      },
      reporterName: 'Kavitha Sharma',
      reporterPhone: '+91-98455-88210',
      reporterEmail: 'kavitha.s@example.org',
      assignedUserId: 'usr-nithanth',
      assignedUserName: 'Nithanth V',
      createdAt: hoursAgoIso(32),
      updatedAt: hoursAgoIso(27),
      scheduledDeadline: hoursAgoIso(8),
      resolvedAt: hoursAgoIso(27.5),
      escalated: false,
      escalationLevel: 0,
      proof: {
        beforeUrl: makeInspectionSvgDataUrl(
          '300mm Main Leak',
          'Surface blowout · Ayyappa Nagar',
          '#1E293B',
          '#38BDF8',
          'before'
        ),
        beforeCaption: 'Active leak at collar joint before valve isolation.',
        beforeUploadedAt: hoursAgoIso(31.5),
        afterUrl: makeInspectionSvgDataUrl(
          'Clamp Seal & Repaved',
          'Pressure 4.2 bar nominal · Leak 0%',
          '#0F172A',
          '#10B981',
          'after'
        ),
        afterCaption: 'Stainless repair sleeve fitted and trench compacted.',
        afterUploadedAt: hoursAgoIso(27.5),
      },
      csatRating: 5,
      csatComment: 'Quick valve shutoff prevented basement flooding.',
    },
    {
      id: 'INC-2611-05',
      title: 'Heat Exhaustion & Minor Collision Near Outer Ring Tech Park',
      description:
        'Two commuters requiring rapid medical stabilization and ambulance transfer near bus bay.',
      category: 'Medical Emergency',
      priority: 'critical',
      status: 'closed',
      department: 'Emergency Medical (EMS)',
      initialDepartment: 'Emergency Medical (EMS)',
      routedBy: 'auto-addon',
      routingConfidence: 98,
      routingRationale: 'Acute medical trauma routed immediately to EMS.',
      triageAccurate: true,
      locationName: 'Mahadevapura Bus Bay',
      address: 'Outer Ring Rd, Mahadevapura, Bengaluru 560048',
      lat: 12.9922,
      lng: 77.6979,
      weather: {
        tempC: 30.2,
        feelsLikeC: 32.0,
        conditionText: 'Sunny',
        conditionType: 'CLEAR',
        humidity: 44,
        windKph: 10,
        windCardinal: 'SE',
        precipChance: 0,
        thunderstormChance: 0,
        observedAt: hoursAgoIso(48),
        source: 'estimated',
      },
      reporterName: 'Vikram Patel',
      reporterPhone: '+91-96112-30041',
      reporterEmail: 'vikram.p@example.org',
      assignedUserId: 'usr-naveen',
      assignedUserName: 'Naveen A',
      createdAt: hoursAgoIso(50),
      updatedAt: hoursAgoIso(48),
      scheduledDeadline: hoursAgoIso(48),
      resolvedAt: hoursAgoIso(48.8),
      escalated: false,
      escalationLevel: 0,
      proof: {
        beforeUrl: makeInspectionSvgDataUrl(
          'EMS Triage Zone',
          'Mahadevapura Bay · Unit EMS-02',
          '#1E293B',
          '#F43F5E',
          'before'
        ),
        beforeCaption: 'On-scene paramedic stabilization initialized.',
        beforeUploadedAt: hoursAgoIso(49.8),
        afterUrl: makeInspectionSvgDataUrl(
          'Transfer Completed',
          'Patients admitted at Vydehi Trauma Center',
          '#0F172A',
          '#10B981',
          'after'
        ),
        afterCaption: 'Scene cleared and ambulance returned to ready pool.',
        afterUploadedAt: hoursAgoIso(48.8),
      },
      csatRating: 5,
      csatComment: 'Ambulance arrived in under 12 minutes.',
    },
    {
      id: 'INC-2611-06',
      title: 'Duplicate Report: Ekta Nagar Drainage Blockage',
      description:
        'Second citizen submission reporting waterlogging at the Ekta Nagar Main Road culvert already being serviced under INC-2611-01.',
      category: 'Flooding & Drainage',
      priority: 'medium',
      status: 'rejected',
      department: 'Flood & Environmental',
      initialDepartment: 'Flood & Environmental',
      routedBy: 'auto-addon',
      routingConfidence: 91,
      routingRationale: 'Auto-flagged duplicate within 65m of INC-2611-01.',
      triageAccurate: true,
      locationName: 'Ekta Nagar Culvert East',
      address: 'Ekta Nagar Main Rd, Bengaluru 560036',
      lat: 13.0186,
      lng: 77.7121,
      reporterName: 'Deepak Verma',
      reporterPhone: '+91-98860-12121',
      reporterEmail: 'deepak.v@example.org',
      createdAt: hoursAgoIso(4.1),
      updatedAt: hoursAgoIso(3.9),
      scheduledDeadline: hoursFromNowIso(20),
      escalated: false,
      escalationLevel: 0,
      rejectionReason: 'Duplicate entry of active incident INC-2611-01 (65m proximity, 82% text overlap). Merged with primary ticket.',
      rejectedBy: 'Nithanth V',
      rejectedAt: hoursAgoIso(3.9),
      duplicateOfId: 'INC-2611-01',
      proof: {},
    },
    {
      id: 'INC-2611-07',
      title: 'Fallen Avenue Tree Obstructing Northbound Lane — Battarahalli',
      description:
        'Large rain-soaked branch blocking one lane near Battarahalli bus stop; initial call routed to Traffic before Public Works chainsaw crew joined.',
      category: 'Roadway Obstruction',
      priority: 'medium',
      status: 'resolved',
      department: 'Public Works & Utilities',
      initialDepartment: 'Traffic & Transit',
      routedBy: 'auto-addon',
      routingConfidence: 74,
      routingRationale: 'Initially routed to Traffic & Transit due to lane closure keyword; reassigned to Public Works.',
      triageAccurate: false,
      locationName: 'Battarahalli Bus Stop',
      address: 'Old Madras Rd, Battarahalli, Bengaluru 560049',
      lat: 13.0258,
      lng: 77.7219,
      weather: {
        tempC: 24.8,
        feelsLikeC: 25.5,
        conditionText: 'Light Rain',
        conditionType: 'LIGHT_RAIN',
        humidity: 79,
        windKph: 16,
        windCardinal: 'SW',
        precipChance: 60,
        thunderstormChance: 15,
        observedAt: hoursAgoIso(19),
        source: 'estimated',
      },
      reporterName: 'Priya Nair',
      reporterPhone: '+91-99800-56431',
      reporterEmail: 'priya.n@example.org',
      assignedUserId: 'usr-nithanth',
      assignedUserName: 'Nithanth V',
      createdAt: hoursAgoIso(22),
      updatedAt: hoursAgoIso(17.5),
      scheduledDeadline: hoursAgoIso(10),
      resolvedAt: hoursAgoIso(17.8),
      escalated: false,
      escalationLevel: 0,
      proof: {
        beforeUrl: makeInspectionSvgDataUrl(
          'Tree Limb Obstruction',
          'Northbound lane blocked · Battarahalli',
          '#1E293B',
          '#F59E0B',
          'before'
        ),
        beforeCaption: 'Fallen limb blocking lane 1.',
        beforeUploadedAt: hoursAgoIso(21.5),
        afterUrl: makeInspectionSvgDataUrl(
          'Lane Cleared & Swept',
          'Timber removed · Traffic flowing normally',
          '#0F172A',
          '#10B981',
          'after'
        ),
        afterCaption: 'Branch sectioned, hauled, and carriageway swept.',
        afterUploadedAt: hoursAgoIso(17.8),
      },
      csatRating: 4,
      csatComment: 'Cleared thoroughly, though took slightly longer during department handoff.',
    },
    {
      id: 'INC-2611-08',
      title: 'Perimeter Security Breach Alert — Municipal Water Pump House',
      description:
        'Motion sensor triggered at Sector 2 booster pump station gate; patrol verification overdue past 2h SLA window.',
      category: 'Public Safety',
      priority: 'high',
      status: 'acknowledged',
      department: 'Law Enforcement',
      initialDepartment: 'Law Enforcement',
      routedBy: 'auto-addon',
      routingConfidence: 90,
      routingRationale: 'Security intrusion sensor routed to Law Enforcement patrol.',
      triageAccurate: true,
      locationName: 'Sector 2 Booster Pump Station',
      address: 'Devasandra Industrial Area, Bengaluru 560036',
      lat: 13.0088,
      lng: 77.7022,
      reporterName: 'SCADA Telemetry Gate',
      reporterPhone: '+91-80-2561-0099',
      reporterEmail: 'scada-alerts@civicshield.org',
      assignedUserId: 'usr-arjun',
      assignedUserName: 'Arjun Nair',
      createdAt: hoursAgoIso(7.2),
      updatedAt: hoursAgoIso(5.0),
      scheduledDeadline: hoursAgoIso(1.2), // Overdue! Will show SLA alert / sweep
      escalated: false,
      escalationLevel: 0,
      proof: {},
    },
  ];

  const resources: ResourceAsset[] = [
    {
      id: 'RES-01',
      name: 'S.E.A Campus Relief Shelter A',
      type: 'shelter',
      department: 'Flood & Environmental',
      location: 'Ekta Nagar, Basavanapura, KR Puram',
      lat: 13.0195,
      lng: 77.7102,
      capacity: 350,
      currentLoad: 42,
      status: 'available',
    },
    {
      id: 'RES-02',
      name: 'EMS Rapid Ambulance Unit 02',
      type: 'medical',
      department: 'Emergency Medical (EMS)',
      location: 'Mahadevapura Staging Post',
      lat: 12.9935,
      lng: 77.6995,
      capacity: 4,
      currentLoad: 1,
      status: 'available',
    },
    {
      id: 'RES-03',
      name: 'Hazmat & Fire Engine Tender F-07',
      type: 'fire',
      department: 'Fire & Hazmat',
      location: 'Hoodi Fire Sub-Station',
      lat: 12.9979,
      lng: 77.7156,
      capacity: 6,
      currentLoad: 5,
      status: 'deployed',
    },
    {
      id: 'RES-04',
      name: 'Dewatering Pump Truck PW-14',
      type: 'flood_unit',
      department: 'Flood & Environmental',
      location: 'KR Puram Municipal Yard',
      lat: 13.0168,
      lng: 77.7109,
      capacity: 2,
      currentLoad: 2,
      status: 'deployed',
    },
    {
      id: 'RES-05',
      name: 'Utility Line Repair Crew U-03',
      type: 'public_works',
      department: 'Public Works & Utilities',
      location: 'Ayyappa Nagar Depot',
      lat: 13.0149,
      lng: 77.7055,
      capacity: 8,
      currentLoad: 3,
      status: 'available',
    },
    {
      id: 'RES-06',
      name: 'Traffic Signal Mobile Van T-04',
      type: 'public_works',
      department: 'Traffic & Transit',
      location: 'Tin Factory / Old Madras Rd',
      lat: 13.0018,
      lng: 77.6901,
      capacity: 3,
      currentLoad: 1,
      status: 'available',
    },
    {
      id: 'RES-07',
      name: 'Sector Patrol Cruiser P-11',
      type: 'police',
      department: 'Law Enforcement',
      location: 'Devasandra Industrial Loop',
      lat: 13.0102,
      lng: 77.7008,
      capacity: 4,
      currentLoad: 2,
      status: 'deployed',
    },
    {
      id: 'RES-08',
      name: 'Whitefield Trauma Triage Bus',
      type: 'medical',
      department: 'Emergency Medical (EMS)',
      location: 'Whitefield Main Rd',
      lat: 12.9875,
      lng: 77.7265,
      capacity: 24,
      currentLoad: 0,
      status: 'available',
    },
  ];

  const alerts: AlertRecord[] = [
    {
      id: 'ALT-01',
      title: 'SLA Level-2 Escalation: Ekta Nagar Culvert Overflow',
      message:
        'INC-2611-01 exceeded 4h deadline while on_scene. Backup pump crew notified and SMS fallback routed to offline field lead.',
      severity: 'critical',
      channel: 'Multi-Channel',
      incidentId: 'INC-2611-01',
      recipientCount: 18,
      deliveredCount: 18,
      smsFallbackCount: 4,
      createdAt: hoursAgoIso(0.5),
      expiresAt: hoursFromNowIso(6),
    },
    {
      id: 'ALT-02',
      title: '11kV Transformer Isolation — Hoodi Circle',
      message:
        'Avoid Hoodi Circle eastbound intersection while Fire & Hazmat Tender F-07 isolates energized transformer housing.',
      severity: 'high',
      channel: 'Push',
      incidentId: 'INC-2611-02',
      recipientCount: 420,
      deliveredCount: 405,
      smsFallbackCount: 15,
      createdAt: hoursAgoIso(2),
      expiresAt: hoursFromNowIso(4),
    },
    {
      id: 'ALT-03',
      title: 'Localized Rain & Runoff Advisory',
      message:
        '80% precipitation probability across KR Puram & Mahadevapura zones. Low-lying culverts placed on proactive monitoring.',
      severity: 'moderate',
      channel: 'SMS Fallback',
      recipientCount: 64,
      deliveredCount: 64,
      smsFallbackCount: 64,
      createdAt: hoursAgoIso(3),
      expiresAt: hoursFromNowIso(12),
    },
  ];

  const smsLogs: SmsDispatchRecord[] = [
    {
      id: 'SMS-01',
      recipientName: 'Meera Deshmukh',
      phone: '+91-98450-55104',
      message: '[CivicShield SLA L2] INC-2611-01 Ekta Nagar overdue 1.5h. Confirm pump status via SMS.',
      reason: 'offline_device',
      status: 'delivered',
      incidentId: 'INC-2611-01',
      createdAt: hoursAgoIso(0.5),
      latencyMs: 1180,
    },
    {
      id: 'SMS-02',
      recipientName: 'Monu Kumar Singh',
      phone: '+91-98450-22419',
      message: '[CivicShield Dispatch] INC-2611-02 Hoodi 11kV arcing. Upload Before photo upon perimeter lock.',
      reason: 'unstable_internet',
      status: 'delivered',
      incidentId: 'INC-2611-02',
      createdAt: hoursAgoIso(2.1),
      latencyMs: 940,
    },
  ];

  const agentLogs: AgentActivityLog[] = [
    {
      id: 'LOG-01',
      agentType: 'coordinator',
      action: 'Auto-Escalation Sweep',
      summary: 'Escalated INC-2611-01 to Level 2 after passing scheduled SLA deadline.',
      createdAt: hoursAgoIso(0.5),
    },
    {
      id: 'LOG-02',
      agentType: 'alert_dispatcher',
      action: 'SMS Fallback Dispatch',
      summary: 'Delivered compact SMS alert to Meera Deshmukh due to offline mobile telemetry.',
      createdAt: hoursAgoIso(0.5),
    },
    {
      id: 'LOG-03',
      agentType: 'risk_analyst',
      action: 'Duplicate Suppression',
      summary: 'Flagged INC-2611-06 as duplicate of INC-2611-01 (65m, 82% text similarity); entry rejected.',
      createdAt: hoursAgoIso(3.9),
    },
  ];

  const historicalTrends: MonthlyTrendPoint[] = [
    { month: '2026-07', incidents: 42, resolved: 37, rejected: 3, escalated: 4, triageAccuracy: 88, meanResolutionHours: 4.1, csat: 4.3 },
    { month: '2026-08', incidents: 48, resolved: 43, rejected: 4, escalated: 3, triageAccuracy: 90, meanResolutionHours: 3.7, csat: 4.4 },
    { month: '2026-09', incidents: 51, resolved: 47, rejected: 3, escalated: 3, triageAccuracy: 91, meanResolutionHours: 3.3, csat: 4.5 },
    { month: '2026-10', incidents: 46, resolved: 43, rejected: 2, escalated: 2, triageAccuracy: 93, meanResolutionHours: 2.9, csat: 4.6 },
  ];

  const settings: AppSettings = {
    autoRoutingAddonEnabled: true,
    autoEscalationEnabled: true,
    smsFallbackAutoTrigger: true,
    monthlyEmailScheduleDay: 1,
    monthlyEmailAutoSend: true,
    recipientEmail: 'kvinay212005@gmail.com',
    duplicateDistanceMeters: 250,
    duplicateSimilarityThreshold: 45,
  };

  return {
    incidents,
    responders,
    resources,
    alerts,
    smsLogs,
    agentMessages: [],
    agentLogs,
    settings,
    historicalTrends,
  };
}

class CivicStore {
  private state: PersistedState;

  constructor() {
    this.state = this.loadFromDisk();
    this.recalculateResponderRiskScores();
  }

  private loadFromDisk(): PersistedState {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as PersistedState;
        if (parsed && Array.isArray(parsed.incidents) && Array.isArray(parsed.responders)) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('Could not load saved store, initializing seed:', err);
    }
    const seed = createInitialSeed();
    this.saveToDisk(seed);
    return seed;
  }

  private saveToDisk(data: PersistedState = this.state): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
    } catch (err) {
      console.error('Failed to persist store:', err);
    }
  }

  public recalculateResponderRiskScores(): void {
    for (const r of this.state.responders) {
      const assigned = Math.max(1, r.tasksAssigned);
      const completionRate = r.tasksCompleted / assigned;
      const overdueRate = r.tasksOverdue / assigned;
      const escalationRate = r.escalationsTriggered / assigned;
      const rawRisk = (1 - completionRate) * 45 + overdueRate * 35 + escalationRate * 20;
      r.riskScore = Math.min(100, Math.max(4, Math.round(rawRisk)));
      if (r.historyMonthly.length > 0) {
        const last = r.historyMonthly[r.historyMonthly.length - 1];
        last.completionRate = Math.round(completionRate * 100);
        last.riskScore = r.riskScore;
        last.tasksCompleted = r.tasksCompleted;
      }
    }
  }

  public computeMetrics(): MetricsSummary {
    const incidents = this.state.incidents;
    const totalIncidents = incidents.length;
    const activeStatuses: IncidentStatus[] = ['reported', 'acknowledged', 'dispatched', 'on_scene'];
    const activeIncidents = incidents.filter((i) => activeStatuses.includes(i.status)).length;
    const resolvedList = incidents.filter((i) => i.status === 'resolved' || i.status === 'closed');
    const resolvedIncidents = resolvedList.length;
    const rejectedIncidents = incidents.filter((i) => i.status === 'rejected').length;
    const escalatedIncidents = incidents.filter((i) => i.escalated).length;

    const triaged = incidents.filter((i) => i.status !== 'rejected');
    const accurateCount = triaged.filter((i) => i.triageAccurate).length;
    const triageAccuracyPct = triaged.length
      ? Number(((accurateCount / triaged.length) * 100).toFixed(1))
      : 100;

    const resolutionDurations = resolvedList
      .filter((i) => i.resolvedAt)
      .map((i) => {
        const diffMs = new Date(i.resolvedAt!).getTime() - new Date(i.createdAt).getTime();
        return Math.max(0.1, diffMs / (1000 * 3600));
      });
    const meanResolutionHours = resolutionDurations.length
      ? Number((resolutionDurations.reduce((a, b) => a + b, 0) / resolutionDurations.length).toFixed(2))
      : 0;

    const rated = incidents.filter((i) => typeof i.csatRating === 'number');
    const avgCsatScore = rated.length
      ? Number((rated.reduce((sum, i) => sum + (i.csatRating ?? 0), 0) / rated.length).toFixed(2))
      : 0;

    const departmentBreakdown: DepartmentMetric[] = ALL_DEPARTMENTS.map((dept) => {
      const deptItems = incidents.filter((i) => i.department === dept);
      const deptResolved = deptItems.filter((i) => i.status === 'resolved' || i.status === 'closed');
      const deptTriaged = deptItems.filter((i) => i.status !== 'rejected');
      const deptAcc = deptTriaged.filter((i) => i.triageAccurate).length;
      const deptResHours = deptResolved
        .filter((i) => i.resolvedAt)
        .map((i) => Math.max(0.1, (new Date(i.resolvedAt!).getTime() - new Date(i.createdAt).getTime()) / 3600000));
      const deptRated = deptItems.filter((i) => typeof i.csatRating === 'number');

      return {
        department: dept,
        total: deptItems.length,
        active: deptItems.filter((i) => activeStatuses.includes(i.status)).length,
        resolved: deptResolved.length,
        rejected: deptItems.filter((i) => i.status === 'rejected').length,
        escalated: deptItems.filter((i) => i.escalated).length,
        triageAccuracyPct: deptTriaged.length ? Math.round((deptAcc / deptTriaged.length) * 100) : 100,
        avgResolutionHours: deptResHours.length
          ? Number((deptResHours.reduce((a, b) => a + b, 0) / deptResHours.length).toFixed(2))
          : 0,
        avgCsat: deptRated.length
          ? Number((deptRated.reduce((s, i) => s + (i.csatRating ?? 0), 0) / deptRated.length).toFixed(2))
          : 0,
      };
    });

    const currentMonthKey = new Date().toISOString().slice(0, 7);
    const currentMonthPoint: MonthlyTrendPoint = {
      month: currentMonthKey,
      incidents: totalIncidents,
      resolved: resolvedIncidents,
      rejected: rejectedIncidents,
      escalated: escalatedIncidents,
      triageAccuracy: Math.round(triageAccuracyPct),
      meanResolutionHours,
      csat: avgCsatScore || 4.7,
    };

    const monthlyTrends = [...this.state.historicalTrends.filter((t) => t.month !== currentMonthKey), currentMonthPoint];

    return {
      totalIncidents,
      activeIncidents,
      resolvedIncidents,
      rejectedIncidents,
      escalatedIncidents,
      triageAccuracyPct,
      meanResolutionHours,
      avgCsatScore,
      csatResponseCount: rated.length,
      departmentBreakdown,
      monthlyTrends,
    };
  }

  public getSnapshot(): WorkspaceSnapshot {
    this.recalculateResponderRiskScores();
    const mapsKeyConfigured = Boolean(
      process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY
    );
    return {
      incidents: this.state.incidents,
      responders: this.state.responders,
      resources: this.state.resources,
      alerts: this.state.alerts,
      smsLogs: this.state.smsLogs,
      agentMessages: this.state.agentMessages,
      agentLogs: this.state.agentLogs,
      settings: this.state.settings,
      metrics: this.computeMetrics(),
      mapsKeyConfigured,
    };
  }

  public detectDuplicates(params: {
    title: string;
    description: string;
    lat: number;
    lng: number;
    excludeId?: string;
  }): DuplicateMatch[] {
    const matches: DuplicateMatch[] = [];
    const maxDist = this.state.settings.duplicateDistanceMeters;
    const minSim = this.state.settings.duplicateSimilarityThreshold;

    for (const inc of this.state.incidents) {
      if (inc.id === params.excludeId || inc.status === 'rejected') continue;
      const dist = Math.round(haversineMeters(params.lat, params.lng, inc.lat, inc.lng));
      const sim = computeTextSimilarity(
        `${params.title} ${params.description}`,
        `${inc.title} ${inc.description}`
      );
      const geoScore = dist <= maxDist ? Math.max(0, 100 - Math.round((dist / maxDist) * 55)) : 0;
      const overall = Math.round(geoScore * 0.55 + sim * 0.45);

      if (dist <= maxDist || sim >= minSim) {
        const reasons: string[] = [];
        if (dist <= maxDist) reasons.push(`${dist}m away`);
        if (sim >= minSim) reasons.push(`${sim}% text match`);
        matches.push({
          incidentId: inc.id,
          title: inc.title,
          status: inc.status,
          distanceMeters: dist,
          textSimilarity: sim,
          overallScore: Math.min(99, Math.max(overall, sim)),
          reason: reasons.join(' · '),
        });
      }
    }

    return matches.sort((a, b) => b.overallScore - a.overallScore).slice(0, 4);
  }

  public createIncident(payload: Omit<IncidentRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): IncidentRecord {
    const now = new Date().toISOString();
    const seq = String(this.state.incidents.length + 1).padStart(2, '0');
    const id = payload.id || `INC-${new Date().toISOString().slice(2, 4)}${new Date().toISOString().slice(5, 7)}-${seq}`;

    const record: IncidentRecord = {
      ...payload,
      id,
      createdAt: now,
      updatedAt: now,
    };

    // Update responder assigned task metrics
    if (record.assignedUserId && record.status !== 'rejected') {
      const responder = this.state.responders.find((r) => r.id === record.assignedUserId);
      if (responder) {
        responder.tasksAssigned += 1;
        // If responder has unstable/offline internet and SMS fallback enabled, automatically queue SMS dispatch!
        if (responder.internetStability !== 'stable' && responder.smsFallbackEnabled) {
          this.dispatchSmsInternal({
            recipientName: responder.name,
            phone: responder.phone,
            message: `[CivicShield Assign] ${record.id} (${record.priority.toUpperCase()}) at ${record.locationName}. Dept: ${record.department}.`,
            reason: responder.internetStability === 'offline' ? 'offline_device' : 'unstable_internet',
            incidentId: record.id,
          });
        }
      }
    }

    this.state.incidents.unshift(record);
    this.recalculateResponderRiskScores();
    this.saveToDisk();
    return record;
  }

  public updateIncident(id: string, patch: Partial<IncidentRecord>): IncidentRecord | null {
    const idx = this.state.incidents.findIndex((i) => i.id === id);
    if (idx === -1) return null;

    const prev = this.state.incidents[idx];
    const now = new Date().toISOString();

    const nextDepartment = patch.department ?? prev.department;
    const triageAccurate =
      patch.triageAccurate !== undefined
        ? patch.triageAccurate
        : nextDepartment === prev.initialDepartment;

    const becomingResolved =
      (patch.status === 'resolved' || patch.status === 'closed') &&
      prev.status !== 'resolved' &&
      prev.status !== 'closed';

    const resolvedAt = becomingResolved ? patch.resolvedAt || now : patch.resolvedAt ?? prev.resolvedAt;

    const updated: IncidentRecord = {
      ...prev,
      ...patch,
      department: nextDepartment,
      triageAccurate,
      resolvedAt,
      updatedAt: now,
      proof: {
        ...prev.proof,
        ...(patch.proof ?? {}),
      },
    };

    if (becomingResolved && updated.assignedUserId) {
      const responder = this.state.responders.find((r) => r.id === updated.assignedUserId);
      if (responder) {
        responder.tasksCompleted += 1;
        const onTime = new Date(resolvedAt!).getTime() <= new Date(updated.scheduledDeadline).getTime();
        if (onTime) responder.tasksOnTime += 1;
      }
    }

    if (patch.csatRating && updated.assignedUserId) {
      const responder = this.state.responders.find((r) => r.id === updated.assignedUserId);
      if (responder) {
        const prevTotal = responder.avgCsat * Math.max(1, responder.tasksCompleted - 1);
        responder.avgCsat = Number(
          ((prevTotal + patch.csatRating) / Math.max(1, responder.tasksCompleted)).toFixed(2)
        );
      }
    }

    this.state.incidents[idx] = updated;
    this.recalculateResponderRiskScores();
    this.saveToDisk();
    return updated;
  }

  public runSlaEscalationSweep(): { escalatedIds: string[]; smsTriggered: number } {
    const nowMs = Date.now();
    const activeStatuses: IncidentStatus[] = ['reported', 'acknowledged', 'dispatched', 'on_scene'];
    const escalatedIds: string[] = [];
    let smsTriggered = 0;

    for (const inc of this.state.incidents) {
      if (!activeStatuses.includes(inc.status)) continue;
      const deadlineMs = new Date(inc.scheduledDeadline).getTime();
      if (Number.isNaN(deadlineMs) || nowMs <= deadlineMs) continue;

      const lastEscalatedMs = inc.escalatedAt ? new Date(inc.escalatedAt).getTime() : 0;
      const shouldEscalate = !inc.escalated || (inc.escalationLevel < 3 && nowMs - lastEscalatedMs > 2 * 3600 * 1000);

      if (shouldEscalate) {
        const nextLevel = Math.min(3, (inc.escalationLevel || 0) + 1) as 1 | 2 | 3;
        inc.escalated = true;
        inc.escalationLevel = nextLevel;
        inc.escalatedAt = new Date().toISOString();
        inc.updatedAt = inc.escalatedAt;
        const overdueMins = Math.max(1, Math.round((nowMs - deadlineMs) / 60000));
        inc.escalationNotes = `Auto-escalated to Level ${nextLevel} (${overdueMins}m past scheduled SLA deadline).`;

        escalatedIds.push(inc.id);

        if (inc.assignedUserId) {
          const responder = this.state.responders.find((r) => r.id === inc.assignedUserId);
          if (responder) {
            responder.tasksOverdue += 1;
            responder.escalationsTriggered += 1;
            if (this.state.settings.smsFallbackAutoTrigger || responder.internetStability !== 'stable') {
              this.dispatchSmsInternal({
                recipientName: responder.name,
                phone: responder.phone,
                message: `[CivicShield SLA L${nextLevel}] ${inc.id} (${inc.locationName}) overdue by ${overdueMins}m. Immediate field update required.`,
                reason: 'sla_escalation',
                incidentId: inc.id,
              });
              smsTriggered += 1;
            }
          }
        }

        this.state.alerts.unshift({
          id: `ALT-${Date.now().toString().slice(-5)}-${escalatedIds.length}`,
          title: `SLA Level-${nextLevel} Escalation: ${inc.id}`,
          message: `${inc.title} exceeded scheduled deadline by ${overdueMins} minutes. Assigned dept: ${inc.department}.`,
          severity: nextLevel >= 2 ? 'critical' : 'high',
          channel: smsTriggered > 0 ? 'Multi-Channel' : 'Push',
          incidentId: inc.id,
          recipientCount: 12,
          deliveredCount: 12,
          smsFallbackCount: smsTriggered,
          createdAt: new Date().toISOString(),
          expiresAt: hoursFromNowIso(6),
        });

        this.state.agentLogs.unshift({
          id: `LOG-${Date.now().toString().slice(-6)}-${escalatedIds.length}`,
          agentType: 'coordinator',
          action: `SLA Escalation L${nextLevel}`,
          summary: `${inc.id} flagged overdue (${overdueMins}m) and escalated automatically.`,
          createdAt: new Date().toISOString(),
        });
      }
    }

    if (escalatedIds.length > 0) {
      this.recalculateResponderRiskScores();
      this.saveToDisk();
    }

    return { escalatedIds, smsTriggered };
  }

  public escalateIncidentManually(id: string, note?: string): IncidentRecord | null {
    const inc = this.state.incidents.find((i) => i.id === id);
    if (!inc) return null;
    const nextLevel = Math.min(3, (inc.escalationLevel || 0) + 1) as 1 | 2 | 3;
    inc.escalated = true;
    inc.escalationLevel = nextLevel;
    inc.escalatedAt = new Date().toISOString();
    inc.updatedAt = inc.escalatedAt;
    inc.escalationNotes = note || `Manual command escalation to Level ${nextLevel}.`;

    if (inc.assignedUserId) {
      const responder = this.state.responders.find((r) => r.id === inc.assignedUserId);
      if (responder) {
        responder.escalationsTriggered += 1;
        this.dispatchSmsInternal({
          recipientName: responder.name,
          phone: responder.phone,
          message: `[CivicShield L${nextLevel} Escalation] ${inc.id} at ${inc.locationName}. ${inc.escalationNotes.slice(0, 75)}`,
          reason: 'sla_escalation',
          incidentId: inc.id,
        });
      }
    }

    this.state.alerts.unshift({
      id: `ALT-${Date.now().toString().slice(-5)}`,
      title: `Escalated L${nextLevel}: ${inc.id}`,
      message: `${inc.title} escalated by command operator. ${inc.escalationNotes}`,
      severity: 'critical',
      channel: 'Multi-Channel',
      incidentId: inc.id,
      recipientCount: 15,
      deliveredCount: 15,
      smsFallbackCount: 1,
      createdAt: new Date().toISOString(),
      expiresAt: hoursFromNowIso(6),
    });

    this.recalculateResponderRiskScores();
    this.saveToDisk();
    return inc;
  }

  private dispatchSmsInternal(input: {
    recipientName: string;
    phone: string;
    message: string;
    reason: SmsDispatchRecord['reason'];
    incidentId?: string;
  }): SmsDispatchRecord {
    const record: SmsDispatchRecord = {
      id: `SMS-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`,
      recipientName: input.recipientName,
      phone: input.phone,
      message: input.message.slice(0, 160),
      reason: input.reason,
      status: 'delivered',
      incidentId: input.incidentId,
      createdAt: new Date().toISOString(),
      latencyMs: Math.floor(650 + Math.random() * 750),
    };
    this.state.smsLogs.unshift(record);
    return record;
  }

  public dispatchSms(input: {
    recipientName: string;
    phone: string;
    message: string;
    reason: SmsDispatchRecord['reason'];
    incidentId?: string;
  }): SmsDispatchRecord {
    const rec = this.dispatchSmsInternal(input);
    this.state.agentLogs.unshift({
      id: `LOG-${Date.now().toString().slice(-6)}`,
      agentType: 'alert_dispatcher',
      action: 'SMS Fallback Sent',
      summary: `Delivered SMS to ${rec.recipientName} (${rec.phone}) · Reason: ${rec.reason}`,
      createdAt: new Date().toISOString(),
    });
    this.saveToDisk();
    return rec;
  }

  public createAlert(input: Omit<AlertRecord, 'id' | 'createdAt'>): AlertRecord {
    const alert: AlertRecord = {
      ...input,
      id: `ALT-${Date.now().toString().slice(-5)}`,
      createdAt: new Date().toISOString(),
    };
    this.state.alerts.unshift(alert);

    // Automatically trigger SMS fallback for any responders currently offline or unstable
    if (alert.channel === 'SMS Fallback' || alert.channel === 'Multi-Channel') {
      const unstableResponders = this.state.responders.filter(
        (r) => r.internetStability !== 'stable' && r.smsFallbackEnabled
      );
      for (const r of unstableResponders) {
        this.dispatchSmsInternal({
          recipientName: r.name,
          phone: r.phone,
          message: `[CivicShield ${alert.severity.toUpperCase()}] ${alert.title}: ${alert.message}`,
          reason: r.internetStability === 'offline' ? 'offline_device' : 'unstable_internet',
          incidentId: alert.incidentId,
        });
      }
      alert.smsFallbackCount = Math.max(alert.smsFallbackCount, unstableResponders.length);
    }

    this.saveToDisk();
    return alert;
  }

  public updateResponder(id: string, patch: Partial<UserResponder>): UserResponder | null {
    const idx = this.state.responders.findIndex((r) => r.id === id);
    if (idx === -1) return null;
    this.state.responders[idx] = { ...this.state.responders[idx], ...patch };
    this.recalculateResponderRiskScores();
    this.saveToDisk();
    return this.state.responders[idx];
  }

  public updateSettings(patch: Partial<AppSettings>): AppSettings {
    this.state.settings = { ...this.state.settings, ...patch };
    this.saveToDisk();
    return this.state.settings;
  }

  public addAgentConversation(
    agentType: AgentMessage['agentType'],
    userText: string,
    assistantText: string
  ): void {
    const now = new Date().toISOString();
    this.state.agentMessages.push(
      {
        id: `MSG-${Date.now()}-u`,
        agentType,
        role: 'user',
        content: userText,
        createdAt: now,
      },
      {
        id: `MSG-${Date.now() + 1}-a`,
        agentType,
        role: 'assistant',
        content: assistantText,
        createdAt: new Date(Date.now() + 1).toISOString(),
      }
    );
    this.state.agentLogs.unshift({
      id: `LOG-${Date.now().toString().slice(-6)}`,
      agentType,
      action: 'Agent Advisory',
      summary: userText.slice(0, 90),
      createdAt: now,
    });
    this.saveToDisk();
  }
}

export const civicStore = new CivicStore();
