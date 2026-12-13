import React, { useState } from 'react';
import { RefreshCw, Send, Sparkles } from 'lucide-react';
import { type AiChatMessage, type AiInsightsPayload, formatINR } from '../shared/types.ts';

interface AiAssistantViewProps {
  insights: AiInsightsPayload | null;
  insightsLoading: boolean;
  insightsError: string | null;
  onRefreshInsights: () => Promise<void>;
  onSendChat: (question: string) => Promise<string>;
}

const PRESET_QUESTIONS = [
  'How much did I spend this month?',
  'Which category has the highest expenses?',
  'How can I reduce unnecessary spending?',
  'Show my monthly spending summary.',
];

export const AiAssistantView: React.FC<AiAssistantViewProps> = ({
  insights,
  insightsLoading,
  insightsError,
  onRefreshInsights,
  onSendChat,
}) => {
  const [messages, setMessages] = useState<AiChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Ask me about your monthly spending, top categories, budget caps, or savings goal progress. I only analyze your authorized SmartPay records.',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const handleAsk = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || sending) return;
    setChatError(null);
    setInput('');

    const userMsg: AiChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    setMessages((prev) => [...prev, userMsg]);
    setSending(true);

    try {
      const answer = await onSendChat(trimmed);
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: answer,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to reach AI assistant.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">AI Money Assistant</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Gemini-powered spending analysis strictly scoped to your authorized records
          </p>
        </div>

        <button
          type="button"
          disabled={insightsLoading}
          onClick={onRefreshInsights}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors self-start disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${insightsLoading ? 'animate-spin' : ''}`} />
          <span>{insightsLoading ? 'Analyzing...' : 'Generate AI Insights'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Structured AI Insights */}
        <div className="lg:col-span-1 space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
              <Sparkles className="w-4 h-4 text-indigo-700" />
              <span>Monthly Financial Insights</span>
            </div>

            {insightsError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {insightsError}
              </div>
            )}

            {insights ? (
              <div className="space-y-4">
                <p className="text-xs text-slate-700 leading-relaxed">{insights.summary}</p>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                  <div>
                    <div className="text-[11px] text-slate-500">Top Category</div>
                    <div className="text-sm font-semibold text-slate-900 mt-0.5">{insights.topCategory}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Suggested Savings</div>
                    <div className="text-sm font-semibold font-mono tabular-nums text-emerald-700 mt-0.5">
                      {formatINR(insights.recommendedMonthlySavingsPaise)}
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                  {insights.insights.map((item, idx) => (
                    <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-xs font-semibold text-slate-900">{item.title}</div>
                      <div className="text-xs text-slate-600 mt-1 leading-relaxed">{item.detail}</div>
                      <div className="text-[11px] text-slate-500 mt-1.5">
                        {item.category} · Impact: {item.impactLevel}
                      </div>
                    </div>
                  ))}
                </div>

                <p className="text-[11px] text-slate-400 leading-relaxed">{insights.disclaimer}</p>
              </div>
            ) : (
              <p className="text-xs text-slate-500 leading-relaxed">
                Click "Generate AI Insights" above to analyze your expenses, budgets, and savings goals through the backend Gemini integration.
              </p>
            )}
          </div>
        </div>

        {/* Right: Interactive Chat */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl flex flex-col min-h-[480px]">
          <div className="p-4 border-b border-slate-100 flex flex-wrap gap-2">
            {PRESET_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={sending}
                onClick={() => handleAsk(q)}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-indigo-50 text-xs font-medium text-slate-700 hover:text-indigo-800 transition-colors"
              >
                {q}
              </button>
            ))}
          </div>

          <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[420px]">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-[#0B1533] text-white'
                      : 'bg-slate-50 border border-slate-200 text-slate-800'
                  }`}
                >
                  {m.text}
                </div>
                <span className="text-[10px] text-slate-400 mt-1 px-1">{m.timestamp}</span>
              </div>
            ))}
            {sending && (
              <div className="text-xs text-slate-500 italic">Analyzing your spending data...</div>
            )}
          </div>

          {chatError && (
            <div className="mx-4 mb-2 p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {chatError}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAsk(input);
            }}
            className="p-4 border-t border-slate-100 flex gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about your spending, budgets, or savings..."
              className="flex-1 h-11 px-4 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="px-4 h-11 rounded-xl bg-indigo-700 text-white text-sm font-medium hover:bg-indigo-800 transition-colors inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Send className="w-4 h-4" />
              <span>Ask</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
