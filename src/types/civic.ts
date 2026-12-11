export type IncidentStatus =
  | 'reported'
  | 'acknowledged'
  | 'dispatched'
  | 'on_scene'
  | 'resolved'
  | 'closed'
  | 'rejected';

export type IncidentPriority = 'critical' | 'high' | 'medium' | 'low';

export type Department =
  | 'Fire & Hazmat'
  | 'Emergency Medical (EMS)'
  | 'Public Works & Utilities'
  | 'Traffic & Transit'
  | 'Law Enforcement'
  | 'Flood & Environmental';

export interface WeatherSnapshot {
  tempC: number;
  feelsLikeC: number;
  conditionText: string;
  conditionType: string;
  humidity: number;
  windKph: number;
  windCardinal: string;
  precipChance: number;
  thunderstormChance: number;
  observedAt: string;
  source: 'google-weather-api' | 'estimated';
}

export interface DuplicateMatch {
  incidentId: string;
  title: string;
  status: IncidentStatus;
  distanceMeters: number;
  textSimilarity: number;
  overallScore: number;
  reason: string;
}

export interface ProofPhotos {
  beforeUrl?: string;
  beforeCaption?: string;
  beforeUploadedAt?: string;
  afterUrl?: string;
  afterCaption?: string;
  afterUploadedAt?: string;
  waiverNote?: string;
}

export interface IncidentRecord {
  id: string;
  title: string;
  description: string;
  category: string;
  priority: IncidentPriority;
  status: IncidentStatus;
  department: Department;
  initialDepartment: Department;
  routedBy: 'auto-addon' | 'manual';
  routingConfidence: number;
  routingRationale?: string;
  triageAccurate: boolean;
  locationName: string;
  address: string;
  placeId?: string;
  plusCode?: string;
  lat: number;
  lng: number;
  weather?: WeatherSnapshot;
  reporterName: string;
  reporterPhone: string;
  reporterEmail: string;
  assignedUserId?: string;
  assignedUserName?: string;
  createdAt: string;
  updatedAt: string;
  scheduledDeadline: string;
  resolvedAt?: string;
  escalated: boolean;
  escalationLevel: 0 | 1 | 2 | 3;
  escalatedAt?: string;
  escalationNotes?: string;
  rejectionReason?: string;
  rejectedBy?: string;
  rejectedAt?: string;
  duplicateOfId?: string;
  proof: ProofPhotos;
  csatRating?: number;
  csatComment?: string;
}

export interface UserMonthlyHistory {
  month: string;
  completionRate: number;
  riskScore: number;
  tasksCompleted: number;
}

export interface UserResponder {
  id: string;
  name: string;
  role: string;
  department: Department;
  email: string;
  phone: string;
  avatarInitials: string;
  status: 'available' | 'deployed' | 'off_duty';
  internetStability: 'stable' | 'unstable' | 'offline';
  smsFallbackEnabled: boolean;
  lat: number;
  lng: number;
  tasksAssigned: number;
  tasksCompleted: number;
  tasksOnTime: number;
  tasksOverdue: number;
  escalationsTriggered: number;
  avgResolutionHours: number;
  avgCsat: number;
  riskScore: number;
  historyMonthly: UserMonthlyHistory[];
}

export interface ResourceAsset {
  id: string;
  name: string;
  type: 'shelter' | 'medical' | 'fire' | 'police' | 'public_works' | 'flood_unit';
  department: Department;
  location: string;
  lat: number;
  lng: number;
  capacity: number;
  currentLoad: number;
  status: 'available' | 'deployed' | 'maintenance';
}

export interface AlertRecord {
  id: string;
  title: string;
  message: string;
  severity: 'critical' | 'high' | 'moderate' | 'advisory';
  channel: 'Push' | 'Email' | 'SMS Fallback' | 'Multi-Channel';
  incidentId?: string;
  recipientCount: number;
  deliveredCount: number;
  smsFallbackCount: number;
  createdAt: string;
  expiresAt: string;
}

export interface SmsDispatchRecord {
  id: string;
  recipientName: string;
  phone: string;
  message: string;
  reason: 'unstable_internet' | 'offline_device' | 'sla_escalation' | 'manual_fallback';
  status: 'queued' | 'delivered' | 'retrying';
  incidentId?: string;
  createdAt: string;
  latencyMs?: number;
}

export type AgentType =
  | 'coordinator'
  | 'risk_analyst'
  | 'resource_manager'
  | 'alert_dispatcher'
  | 'field_ops';

export interface AgentMessage {
  id: string;
  agentType: AgentType;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface AgentActivityLog {
  id: string;
  agentType: AgentType;
  action: string;
  summary: string;
  createdAt: string;
}

export interface AppSettings {
  autoRoutingAddonEnabled: boolean;
  autoEscalationEnabled: boolean;
  smsFallbackAutoTrigger: boolean;
  monthlyEmailScheduleDay: number;
  monthlyEmailAutoSend: boolean;
  recipientEmail: string;
  duplicateDistanceMeters: number;
  duplicateSimilarityThreshold: number;
}

export interface DepartmentMetric {
  department: Department;
  total: number;
  active: number;
  resolved: number;
  rejected: number;
  escalated: number;
  triageAccuracyPct: number;
  avgResolutionHours: number;
  avgCsat: number;
}

export interface MonthlyTrendPoint {
  month: string;
  incidents: number;
  resolved: number;
  rejected: number;
  escalated: number;
  triageAccuracy: number;
  meanResolutionHours: number;
  csat: number;
}

export interface MetricsSummary {
  totalIncidents: number;
  activeIncidents: number;
  resolvedIncidents: number;
  rejectedIncidents: number;
  escalatedIncidents: number;
  triageAccuracyPct: number;
  meanResolutionHours: number;
  avgCsatScore: number;
  csatResponseCount: number;
  departmentBreakdown: DepartmentMetric[];
  monthlyTrends: MonthlyTrendPoint[];
}

export interface WorkspaceSnapshot {
  incidents: IncidentRecord[];
  responders: UserResponder[];
  resources: ResourceAsset[];
  alerts: AlertRecord[];
  smsLogs: SmsDispatchRecord[];
  agentMessages: AgentMessage[];
  agentLogs: AgentActivityLog[];
  settings: AppSettings;
  metrics: MetricsSummary;
  mapsKeyConfigured: boolean;
}
