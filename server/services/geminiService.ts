import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import type { AgentType, Department, IncidentPriority, WorkspaceSnapshot } from '../../src/types/civic.js';

function createAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const VALID_DEPARTMENTS: Department[] = [
  'Fire & Hazmat',
  'Emergency Medical (EMS)',
  'Public Works & Utilities',
  'Traffic & Transit',
  'Law Enforcement',
  'Flood & Environmental',
];

const VALID_PRIORITIES: IncidentPriority[] = ['critical', 'high', 'medium', 'low'];

export interface AutoRouteResult {
  department: Department;
  priority: IncidentPriority;
  confidence: number;
  rationale: string;
  usedGemini: boolean;
}

function heuristicRoute(title: string, description: string, category: string): AutoRouteResult {
  const text = `${title} ${description} ${category}`.toLowerCase();
  if (/(fire|smoke|chemical|gas leak|hazmat|burn|explosion|transformer spark)/.test(text)) {
    return {
      department: 'Fire & Hazmat',
      priority: /(explosion|chemical|blaze|trapped)/.test(text) ? 'critical' : 'high',
      confidence: 89,
      rationale: 'Matched thermal, combustion, or hazardous material indicators.',
      usedGemini: false,
    };
  }
  if (/(medical|injury|cardiac|ambulance|unconscious|collapse|bleeding|hospital)/.test(text)) {
    return {
      department: 'Emergency Medical (EMS)',
      priority: /(cardiac|unconscious|bleeding|critical)/.test(text) ? 'critical' : 'high',
      confidence: 91,
      rationale: 'Matched acute medical distress and EMS dispatch criteria.',
      usedGemini: false,
    };
  }
  if (/(flood|drain|storm|waterlogging|sewage|overflow|rain|monsoon|tree fall)/.test(text)) {
    return {
      department: 'Flood & Environmental',
      priority: /(submerged|flash flood|overflow)/.test(text) ? 'high' : 'medium',
      confidence: 87,
      rationale: 'Matched hydrological, stormwater, or environmental hazard keywords.',
      usedGemini: false,
    };
  }
  if (/(traffic|signal|intersection|roadblock|accident|collision|highway|metro|bus)/.test(text)) {
    return {
      department: 'Traffic & Transit',
      priority: /(collision|highway|gridlock)/.test(text) ? 'high' : 'medium',
      confidence: 86,
      rationale: 'Matched arterial corridor, signalization, or transit disruption terms.',
      usedGemini: false,
    };
  }
  if (/(security|crime|theft|crowd|riot|trespass|assault|police)/.test(text)) {
    return {
      department: 'Law Enforcement',
      priority: /(assault|weapon|riot)/.test(text) ? 'critical' : 'high',
      confidence: 85,
      rationale: 'Matched public safety and law enforcement response triggers.',
      usedGemini: false,
    };
  }
  return {
    department: 'Public Works & Utilities',
    priority: /(power outage|main break|live wire|collapse)/.test(text) ? 'high' : 'medium',
    confidence: 84,
    rationale: 'Matched municipal infrastructure, power, or water utility maintenance scope.',
    usedGemini: false,
  };
}

export async function classifyAndRouteIncident(input: {
  title: string;
  description: string;
  category: string;
  weatherCondition?: string;
  precipChance?: number;
}): Promise<AutoRouteResult> {
  const ai = createAiClient();
  if (!ai) {
    return heuristicRoute(input.title, input.description, input.category);
  }

  try {
    const prompt = `Classify this civic incident and route it to the single most appropriate department.
Title: ${input.title}
Category: ${input.category}
Description: ${input.description}
Weather: ${input.weatherCondition ?? 'Unknown'} (Precip chance: ${input.precipChance ?? 0}%)

Allowed departments: ${VALID_DEPARTMENTS.join(', ')}.
Allowed priorities: ${VALID_PRIORITIES.join(', ')}.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You are CivicShield AI automated department router. Output accurate department routing, priority, confidence (60-99), and a concise 1-sentence rationale.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            department: { type: Type.STRING, description: 'One of the allowed department names exactly.' },
            priority: { type: Type.STRING, description: 'One of: critical, high, medium, low.' },
            confidence: { type: Type.INTEGER, description: 'Confidence percentage from 60 to 99.' },
            rationale: { type: Type.STRING, description: 'Short 1-sentence explanation.' },
          },
          required: ['department', 'priority', 'confidence', 'rationale'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<AutoRouteResult>;
    const matchedDept = VALID_DEPARTMENTS.find(
      (d) => d.toLowerCase() === (parsed.department ?? '').toLowerCase()
    );
    const matchedPriority = VALID_PRIORITIES.find(
      (p) => p.toLowerCase() === (parsed.priority ?? '').toLowerCase()
    );

    if (matchedDept && matchedPriority) {
      return {
        department: matchedDept,
        priority: matchedPriority,
        confidence: Math.min(99, Math.max(60, Number(parsed.confidence ?? 88))),
        rationale: parsed.rationale || 'Classified via CivicShield automated routing model.',
        usedGemini: true,
      };
    }
  } catch (err) {
    console.warn('Gemini auto-routing fallback used:', err);
  }

  return heuristicRoute(input.title, input.description, input.category);
}

const AGENT_PERSONAS: Record<
  AgentType,
  { name: string; instruction: string }
> = {
  coordinator: {
    name: 'Incident Coordinator',
    instruction:
      'You are the CivicShield AI Incident Coordinator. Synthesize active incidents, SLA escalations, duplicate reports, and multi-department handoffs. Cite exact incident IDs, counts, and timestamps from the provided operational state. Keep recommendations actionable and note that human operators authorize final field actions.',
  },
  risk_analyst: {
    name: 'Risk & Weather Analyst',
    instruction:
      'You are the CivicShield AI Risk Analyst. Evaluate responder Risk Scores, SLA overdue patterns, weather hazards (rain, wind, heat, thunderstorm probability), and cascading infrastructure exposure using the live snapshot data.',
  },
  resource_manager: {
    name: 'Resource Manager',
    instruction:
      'You are the CivicShield AI Resource Manager. Analyze asset capacity, current load, responder availability, and optimal unit allocation across departments using exact unit names and load figures from the live snapshot.',
  },
  alert_dispatcher: {
    name: 'Alert & SMS Dispatcher',
    instruction:
      'You are the CivicShield AI Alert & SMS Fallback Dispatcher. Advise on OASIS CAP-aligned public notifications, channel selection, and SMS fallback targeting for responders/citizens with unstable or offline internet connectivity.',
  },
  field_ops: {
    name: 'Field Operations Lead',
    instruction:
      'You are the CivicShield AI Field Operations Lead. Provide tactical guidance on on-scene verification, Before/After proof photo capture requirements, crew safety under local weather conditions, and overdue deadline remediation.',
  },
};

export async function queryResponderAgent(
  agentType: AgentType,
  userMessage: string,
  snapshot: WorkspaceSnapshot
): Promise<{ reply: string; modelUsed: string }> {
  const persona = AGENT_PERSONAS[agentType];
  const ai = createAiClient();

  const compactContext = {
    timestamp: new Date().toISOString(),
    metrics: snapshot.metrics,
    activeOrEscalatedIncidents: snapshot.incidents
      .filter((i) => i.status !== 'closed' && i.status !== 'rejected')
      .slice(0, 12)
      .map((i) => ({
        id: i.id,
        title: i.title,
        priority: i.priority,
        status: i.status,
        department: i.department,
        location: i.locationName,
        escalated: i.escalated,
        escalationLevel: i.escalationLevel,
        deadline: i.scheduledDeadline,
        weather: i.weather ? `${i.weather.tempC}°C ${i.weather.conditionText}` : 'N/A',
        hasBeforePhoto: Boolean(i.proof.beforeUrl),
        hasAfterPhoto: Boolean(i.proof.afterUrl),
      })),
    responders: snapshot.responders.map((r) => ({
      name: r.name,
      department: r.department,
      status: r.status,
      internetStability: r.internetStability,
      riskScore: r.riskScore,
      completionRate: r.tasksAssigned ? Math.round((r.tasksCompleted / r.tasksAssigned) * 100) : 100,
    })),
    resources: snapshot.resources.map((res) => ({
      name: res.name,
      type: res.type,
      status: res.status,
      load: `${res.currentLoad}/${res.capacity}`,
    })),
    recentSmsFallbacks: snapshot.smsLogs.slice(0, 5),
  };

  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `LIVE OPERATIONAL SNAPSHOT (JSON):
${JSON.stringify(compactContext, null, 2)}

OPERATOR QUESTION:
${userMessage}`,
    config: {
      systemInstruction: `${persona.instruction} Always ground your response in the JSON snapshot above. Format clearly with concise bullet points. Never invent incident IDs or responder names not present in the snapshot.`,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error('Gemini returned an empty response.');
  }

  return { reply: text, modelUsed: 'gemini-4-hydrogen' };
}
