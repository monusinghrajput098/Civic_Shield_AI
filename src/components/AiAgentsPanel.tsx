import { useState, type FormEvent } from 'react';
import { Bot, Send } from 'lucide-react';
import type { AgentActivityLog, AgentMessage, AgentType } from '../types/civic';
import { formatRelativeTime } from '../lib/geoUtils';

const PERSONAS: { id: AgentType; title: string; subtitle: string; samplePrompt: string }[] = [
  {
    id: 'coordinator',
    title: 'Incident Coordinator',
    subtitle: 'Cross-department triage, SLA escalations & duplicate oversight',
    samplePrompt: 'Summarize all active or escalated incidents and recommend immediate priority actions.',
  },
  {
    id: 'risk_analyst',
    title: 'Risk & Weather Analyst',
    subtitle: 'Responder Risk Scores, weather impact & cascading hazards',
    samplePrompt: 'Which responders have elevated risk scores and how does current weather affect active tasks?',
  },
  {
    id: 'resource_manager',
    title: 'Resource Manager',
    subtitle: 'Unit capacity, load balancing & equipment staging',
    samplePrompt: 'Identify available shelter and utility units we can reallocate to KR Puram right now.',
  },
  {
    id: 'alert_dispatcher',
    title: 'Alert & SMS Dispatcher',
    subtitle: 'Public alerts & SMS fallback targeting for unstable networks',
    samplePrompt: 'Draft a compact SMS fallback alert for offline responders regarding overdue tasks.',
  },
  {
    id: 'field_ops',
    title: 'Field Operations Lead',
    subtitle: 'On-scene execution, Before/After proof checks & crew safety',
    samplePrompt: 'Which incidents are missing Before or After proof photos prior to closeout?',
  },
];

interface AiAgentsPanelProps {
  messages: AgentMessage[];
  logs: AgentActivityLog[];
  onSendMessage: (agentType: AgentType, message: string) => Promise<void>;
}

export function AiAgentsPanel({ messages, logs, onSendMessage }: AiAgentsPanelProps) {
  const [selectedAgent, setSelectedAgent] = useState<AgentType>('coordinator');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activePersona = PERSONAS.find((p) => p.id === selectedAgent) || PERSONAS[0];
  const agentThread = messages.filter((m) => m.agentType === selectedAgent);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;
    const text = input.trim();
    setInput('');
    setErrorMsg(null);
    setLoading(true);
    try {
      await onSendMessage(selectedAgent, text);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach AI responder agent.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: 5 Role-Specific Personas + Activity Log */}
      <div className="lg:col-span-4 space-y-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
          <div className="px-4 py-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Responder Personas (5 Roles)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Grounded in live incidents, weather, and risk data
            </p>
          </div>
          {PERSONAS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedAgent(p.id)}
              className={`w-full text-left px-4 py-3 transition-colors ${
                selectedAgent === p.id
                  ? 'bg-blue-50/70 dark:bg-blue-950/30'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{p.title}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{p.subtitle}</div>
            </button>
          ))}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
          <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Recent Agent & System Activity
          </h4>
          <div className="space-y-2.5 max-h-64 overflow-y-auto">
            {logs.slice(0, 8).map((log) => (
              <div key={log.id} className="text-xs border-b border-slate-100 dark:border-slate-800 pb-2 last:border-0">
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                  <span>{log.action}</span>
                  <span>{formatRelativeTime(log.createdAt)}</span>
                </div>
                <p className="text-slate-700 dark:text-slate-300 mt-0.5">{log.summary}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right: Grounded Chat Console */}
      <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg flex flex-col h-[600px]">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bot className="w-4 h-4 text-blue-600" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {activePersona.title}
              </h3>
              <p className="text-[11px] text-slate-500">{activePersona.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setInput(activePersona.samplePrompt)}
            className="text-xs font-medium text-blue-600 hover:text-blue-700 underline whitespace-nowrap"
          >
            Insert Sample Query
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {agentThread.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-2">
              <Bot className="w-7 h-7 text-slate-400" />
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Ask {activePersona.title} for operational guidance
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Responses are grounded directly in live incident records, SLA deadlines, weather observations, and responder risk metrics. Human operators verify and authorize all actions.
              </p>
            </div>
          ) : (
            agentThread.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-lg px-4 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {msg.content}
                </div>
              </div>
            ))
          )}

          {loading && (
            <div className="text-xs text-slate-500 font-mono">
              Analyzing live operational records...
            </div>
          )}
          {errorMsg && (
            <div className="p-3 rounded bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="p-4 border-t border-slate-200 dark:border-slate-800 flex gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Ask ${activePersona.title}...`}
            className="flex-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
