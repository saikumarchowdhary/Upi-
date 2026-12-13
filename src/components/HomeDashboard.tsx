import React from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  PiggyBank,
  Plus,
  QrCode,
  Send,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import {
  type AiInsightsPayload,
  type SavingsGoal,
  type Transaction,
  type UserProfile,
  formatINR,
} from '../shared/types.ts';

interface HomeDashboardProps {
  profile: UserProfile;
  transactions: Transaction[];
  totalMonthlySpentPaise: number;
  monthlyIncomePaise: number;
  savingsGoals: SavingsGoal[];
  aiInsights: AiInsightsPayload | null;
  seedingDemo: boolean;
  onLoadDemoDataset: () => void;
  onNavigate: (tab: 'home' | 'payments' | 'analytics' | 'ai' | 'profile', subAction?: string) => void;
  onSelectTransaction: (tx: Transaction) => void;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  profile,
  transactions,
  totalMonthlySpentPaise,
  monthlyIncomePaise,
  savingsGoals,
  aiInsights,
  seedingDemo,
  onLoadDemoDataset,
  onNavigate,
  onSelectTransaction,
}) => {
  const recentTx = transactions.slice(0, 6);
  const firstName = profile.displayName.split(' ')[0] || 'User';

  return (
    <div className="space-y-6">
      {/* Welcome & Demo Disclosure */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Welcome back, {firstName}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {profile.upiHandle} · {profile.isDemo ? 'Demo Sandbox Account' : 'Simulated Wallet Workspace'}
          </p>
        </div>

        {!profile.seededDemoData && (
          <button
            type="button"
            disabled={seedingDemo}
            onClick={onLoadDemoDataset}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-700 text-white text-sm font-medium hover:bg-indigo-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            <span>{seedingDemo ? 'Loading Sample Data...' : 'Load Sample FinTech Data'}</span>
          </button>
        )}
      </div>

      {/* Primary Hero Split: Simulated Demo Wallet Card + KPI Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        {/* Simulated Wallet Balance Card (Focal Anchor) */}
        <div className="lg:col-span-1 bg-[#0B1533] text-white rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-300">Simulated Demo Wallet Balance</span>
              <Wallet className="w-4 h-4 text-indigo-300" />
            </div>
            <div className="text-3xl font-semibold font-mono tabular-nums tracking-tight mt-3">
              {formatINR(profile.demoWalletBalancePaise)}
            </div>
            <p className="text-xs text-slate-300 mt-2 leading-relaxed">
              Sandbox balance for testing only — separate from any real bank account.
            </p>
          </div>

          <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between text-xs">
            <span className="text-slate-300 font-mono truncate">{profile.upiHandle}</span>
            <button
              type="button"
              onClick={() => onNavigate('payments', 'pay')}
              className="text-indigo-300 font-medium hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Send Money
            </button>
          </div>
        </div>

        {/* Income, Spending & Savings Progress */}
        <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between">
            <div>
              <div className="text-xs font-medium text-slate-500">Monthly Income</div>
              <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-2">
                {formatINR(monthlyIncomePaise)}
              </div>
            </div>
            <div className="mt-4 text-xs text-emerald-700 font-medium flex items-center gap-1.5">
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span>Recorded credits & salary</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between">
            <div>
              <div className="text-xs font-medium text-slate-500">Monthly Spending</div>
              <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-2">
                {formatINR(totalMonthlySpentPaise)}
              </div>
            </div>
            <div className="mt-4 text-xs text-slate-600 font-medium flex items-center gap-1.5">
              <ArrowUpRight className="w-3.5 h-3.5 text-amber-600" />
              <span>
                {monthlyIncomePaise > 0
                  ? `${Math.min(100, Math.round((totalMonthlySpentPaise / monthlyIncomePaise) * 100))}% of monthly income utilized`
                  : 'Track expenses to view ratio'}
              </span>
            </div>
          </div>

          {/* Quick Actions Bar */}
          <div className="sm:col-span-2 bg-white border border-slate-200 rounded-2xl p-4">
            <div className="text-xs font-medium text-slate-500 mb-3">Quick Actions</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('payments', 'pay')}
                className="min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 text-slate-900 text-xs font-medium flex items-center justify-center gap-2 transition-colors"
              >
                <Send className="w-4 h-4 text-indigo-700 shrink-0" />
                <span className="whitespace-nowrap">Pay UPI ID</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('payments', 'qr')}
                className="min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 text-slate-900 text-xs font-medium flex items-center justify-center gap-2 transition-colors"
              >
                <QrCode className="w-4 h-4 text-indigo-700 shrink-0" />
                <span className="whitespace-nowrap">Scan / My QR</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('analytics', 'expenses')}
                className="min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 text-slate-900 text-xs font-medium flex items-center justify-center gap-2 transition-colors"
              >
                <Plus className="w-4 h-4 text-indigo-700 shrink-0" />
                <span className="whitespace-nowrap">Add Expense</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('analytics', 'splits')}
                className="min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 text-slate-900 text-xs font-medium flex items-center justify-center gap-2 transition-colors"
              >
                <Users className="w-4 h-4 text-indigo-700 shrink-0" />
                <span className="whitespace-nowrap">Split Bills</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Grid: Recent Transactions + Savings & AI Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Transactions */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h2 className="text-base font-semibold text-slate-900">Recent Transactions</h2>
            <button
              type="button"
              onClick={() => onNavigate('payments', 'history')}
              className="text-xs font-medium text-indigo-700 hover:underline whitespace-nowrap"
            >
              View all ({transactions.length})
            </button>
          </div>

          {recentTx.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-slate-600">No simulated UPI transactions recorded yet.</p>
              <button
                type="button"
                onClick={() => onNavigate('payments', 'pay')}
                className="mt-3 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors"
              >
                Make First Simulated Payment
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentTx.map((tx) => (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => onSelectTransaction(tx)}
                  className="w-full py-3.5 flex items-center justify-between gap-4 text-left hover:bg-slate-50 px-2 -mx-2 rounded-xl transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        tx.direction === 'credit'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {tx.direction === 'credit' ? (
                        <ArrowDownLeft className="w-4 h-4" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">{tx.counterpartyName}</div>
                      <div className="text-xs text-slate-500 truncate mt-0.5">
                        {tx.category} · {tx.txDate} · {tx.status}
                      </div>
                    </div>
                  </div>
                  <div
                    className={`text-sm font-mono tabular-nums font-medium shrink-0 ${
                      tx.direction === 'credit' ? 'text-emerald-700' : 'text-slate-900'
                    }`}
                  >
                    {tx.direction === 'credit' ? '+' : '-'}
                    {formatINR(tx.amountPaise)}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Column: Savings Progress & AI Preview */}
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2">
                <PiggyBank className="w-4 h-4 text-indigo-700" />
                <h2 className="text-base font-semibold text-slate-900">Savings Progress</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('analytics', 'goals')}
                className="text-xs font-medium text-indigo-700 hover:underline whitespace-nowrap"
              >
                Manage
              </button>
            </div>

            {savingsGoals.length === 0 ? (
              <p className="text-xs text-slate-500">
                Create a savings goal in Analytics to track progress toward targets.
              </p>
            ) : (
              <div className="space-y-4">
                {savingsGoals.slice(0, 3).map((goal) => {
                  const pct = Math.min(100, Math.round((goal.savedPaise / goal.targetPaise) * 100));
                  return (
                    <div key={goal.id}>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-medium text-slate-800 truncate">{goal.title}</span>
                        <span className="font-mono tabular-nums text-slate-600 shrink-0">{pct}%</span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-indigo-700 rounded-full transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-1">
                        {formatINR(goal.savedPaise)} of {formatINR(goal.targetPaise)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-700" />
                <h2 className="text-base font-semibold text-slate-900">AI Money Insights</h2>
              </div>
            </div>
            {aiInsights ? (
              <div className="space-y-2">
                <p className="text-xs text-slate-700 leading-relaxed">{aiInsights.summary}</p>
                <div className="text-xs text-slate-500">
                  Top category: <span className="font-medium text-slate-900">{aiInsights.topCategory}</span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-600 leading-relaxed">
                Ask Gemini AI to summarize your monthly spending, spot high-spend categories, and recommend realistic budget caps.
              </p>
            )}
            <button
              type="button"
              onClick={() => onNavigate('ai')}
              className="mt-4 w-full h-10 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors"
            >
              Open AI Financial Assistant
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
