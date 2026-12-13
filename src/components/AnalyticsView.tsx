import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  PiggyBank,
  Plus,
  Trash2,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  type Budget,
  type Expense,
  type ExpenseCategory,
  type Friend,
  type GroupExpense,
  type SavingsContribution,
  type SavingsGoal,
  type Settlement,
  type SplitGroup,
  type TransactionCategory,
  currentMonthKey,
  formatINR,
  rupeesToPaise,
  suggestCategory,
} from '../shared/types.ts';
import { DEMO_AVATARS } from '../shared/seedData.ts';

interface AnalyticsViewProps {
  initialSubTab?: 'expenses' | 'budgets' | 'splits' | 'goals';
  expenses: Expense[];
  budgets: Budget[];
  friends: Friend[];
  groups: SplitGroup[];
  groupExpenses: GroupExpense[];
  settlements: Settlement[];
  savingsGoals: SavingsGoal[];
  contributions: SavingsContribution[];
  onSaveExpense: (data: {
    id?: string;
    type: 'expense' | 'income';
    title: string;
    category: TransactionCategory;
    amountPaise: number;
    expenseDate: string;
    notes: string;
  }) => Promise<void>;
  onDeleteExpense: (id: string) => Promise<void>;
  onSaveBudget: (category: ExpenseCategory, limitPaise: number, monthKey: string) => Promise<void>;
  onAddFriend: (name: string, upiHandle: string) => Promise<void>;
  onCreateGroup: (name: string, memberNames: string[]) => Promise<void>;
  onAddGroupExpense: (input: {
    groupId: string;
    title: string;
    paidBy: string;
    totalPaise: number;
    splitMode: 'equal' | 'custom';
    customSharesPaise?: Record<string, number>;
  }) => Promise<void>;
  onCreateSettlement: (input: {
    groupId: string;
    fromName: string;
    toName: string;
    amountPaise: number;
    verifyWithProvider: boolean;
  }) => Promise<void>;
  onCreateGoal: (title: string, targetPaise: number, targetDate: string) => Promise<void>;
  onContributeGoal: (goalId: string, amountPaise: number, note: string) => Promise<void>;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  initialSubTab = 'expenses',
  expenses,
  budgets,
  friends,
  groups,
  groupExpenses,
  settlements,
  savingsGoals,
  contributions,
  onSaveExpense,
  onDeleteExpense,
  onSaveBudget,
  onAddFriend,
  onCreateGroup,
  onAddGroupExpense,
  onCreateSettlement,
  onCreateGoal,
  onContributeGoal,
}) => {
  const [subTab, setSubTab] = useState<'expenses' | 'budgets' | 'splits' | 'goals'>(initialSubTab);
  const [reportPeriod, setReportPeriod] = useState<'daily' | 'weekly' | 'monthly'>('monthly');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Expense Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [expType, setExpType] = useState<'expense' | 'income'>('expense');
  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState<TransactionCategory>('Food');
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expNotes, setExpNotes] = useState('');

  // Budget Form State
  const [budgetCat, setBudgetCat] = useState<ExpenseCategory>('Food');
  const [budgetLimit, setBudgetLimit] = useState('');
  const monthKey = currentMonthKey();

  // Bill Split State
  const [friendName, setFriendName] = useState('');
  const [friendUpi, setFriendUpi] = useState('');
  const [groupName, setGroupName] = useState('');
  const [selectedFriendsForGroup, setSelectedFriendsForGroup] = useState<string[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string>(groups[0]?.id ?? '');
  const [geTitle, setGeTitle] = useState('');
  const [gePaidBy, setGePaidBy] = useState('You');
  const [geAmount, setGeAmount] = useState('');
  const [geSplitMode, setGeSplitMode] = useState<'equal' | 'custom'>('equal');
  const [geCustomShares, setGeCustomShares] = useState<Record<string, string>>({});

  // Savings Goal State
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalDate, setGoalDate] = useState('2027-06-30');
  const [contribAmounts, setContribAmounts] = useState<Record<string, string>>({});

  const resolvedGroupId = groups.some((g) => g.id === activeGroupId) ? activeGroupId : (groups[0]?.id ?? '');
  const activeGroup = groups.find((g) => g.id === resolvedGroupId) ?? null;

  // Report computations
  const periodFilteredExpenses = useMemo(() => {
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const weekAgo = new Date(now);
    weekAgo.setDate(now.getDate() - 7);
    const weekStr = weekAgo.toISOString().slice(0, 10);
    const monthPrefix = todayStr.slice(0, 7);

    return expenses.filter((e) => {
      if (reportPeriod === 'daily') return e.expenseDate === todayStr;
      if (reportPeriod === 'weekly') return e.expenseDate >= weekStr;
      return e.expenseDate.startsWith(monthPrefix) || expenses.length <= 15;
    });
  }, [expenses, reportPeriod]);

  const categoryTotals = useMemo(() => {
    const map: Record<string, number> = {};
    for (const e of periodFilteredExpenses) {
      if (e.type === 'expense') {
        map[e.category] = (map[e.category] ?? 0) + e.amountPaise;
      }
    }
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [periodFilteredExpenses]);

  const totalPeriodSpend = useMemo(
    () => categoryTotals.reduce((sum, [, val]) => sum + val, 0),
    [categoryTotals]
  );

  const totalPeriodIncome = useMemo(
    () =>
      periodFilteredExpenses
        .filter((e) => e.type === 'income')
        .reduce((sum, e) => sum + e.amountPaise, 0),
    [periodFilteredExpenses]
  );

  // Spend per category for current month (for budgets)
  const monthlyCategorySpend = useMemo(() => {
    const map: Record<string, number> = {};
    for (const e of expenses) {
      if (e.type === 'expense') {
        map[e.category] = (map[e.category] ?? 0) + e.amountPaise;
      }
    }
    return map;
  }, [expenses]);

  // Group net balances
  const activeGroupBalances = useMemo(() => {
    if (!activeGroup) return {};
    const bal: Record<string, number> = {};
    for (const m of activeGroup.memberNames) bal[m] = 0;

    for (const exp of groupExpenses.filter((e) => e.groupId === activeGroup.id)) {
      bal[exp.paidBy] = (bal[exp.paidBy] ?? 0) + exp.totalPaise;
      if (exp.splitMode === 'custom' && exp.customSharesPaise) {
        for (const [member, share] of Object.entries(exp.customSharesPaise)) {
          bal[member] = (bal[member] ?? 0) - share;
        }
      } else {
        const count = activeGroup.memberNames.length;
        const base = Math.floor(exp.totalPaise / count);
        let rem = exp.totalPaise - base * count;
        for (const m of activeGroup.memberNames) {
          const share = base + (rem > 0 ? 1 : 0);
          if (rem > 0) rem -= 1;
          bal[m] = (bal[m] ?? 0) - share;
        }
      }
    }

    for (const st of settlements.filter((s) => s.groupId === activeGroup.id && s.status === 'Verified')) {
      bal[st.fromName] = (bal[st.fromName] ?? 0) + st.amountPaise;
      bal[st.toName] = (bal[st.toName] ?? 0) - st.amountPaise;
    }

    return bal;
  }, [activeGroup, groupExpenses, settlements]);

  const handleExpenseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const paise = rupeesToPaise(expAmount);
    if (!paise) {
      setErrorMsg('Please enter a valid positive INR amount.');
      return;
    }
    setBusy(true);
    try {
      await onSaveExpense({
        id: editingId ?? undefined,
        type: expType,
        title: expTitle.trim(),
        category: expType === 'income' ? 'Income' : expCategory,
        amountPaise: paise,
        expenseDate: expDate,
        notes: expNotes.trim(),
      });
      setEditingId(null);
      setExpTitle('');
      setExpAmount('');
      setExpNotes('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save expense.');
    } finally {
      setBusy(false);
    }
  };

  const handleBudgetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const paise = rupeesToPaise(budgetLimit);
    if (!paise) {
      setErrorMsg('Enter a valid monthly budget limit in INR.');
      return;
    }
    setBusy(true);
    try {
      await onSaveBudget(budgetCat, paise, monthKey);
      setBudgetLimit('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save budget.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddFriendSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!friendName.trim() || !/^[a-zA-Z0-9._-]+@[a-zA-Z0-9]+$/.test(friendUpi.trim())) {
      setErrorMsg('Enter a friend name and valid UPI handle (e.g. friend@okaxis).');
      return;
    }
    setBusy(true);
    try {
      await onAddFriend(friendName.trim(), friendUpi.trim());
      setFriendName('');
      setFriendUpi('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not add friend.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateGroupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!groupName.trim()) {
      setErrorMsg('Enter a group name.');
      return;
    }
    const members = ['You', ...selectedFriendsForGroup];
    setBusy(true);
    try {
      await onCreateGroup(groupName.trim(), members);
      setGroupName('');
      setSelectedFriendsForGroup([]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create group.');
    } finally {
      setBusy(false);
    }
  };

  const handleGroupExpenseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!activeGroup) return;
    const totalPaise = rupeesToPaise(geAmount);
    if (!totalPaise) {
      setErrorMsg('Enter a valid total amount in INR.');
      return;
    }

    let customSharesPaise: Record<string, number> | undefined;
    if (geSplitMode === 'custom') {
      customSharesPaise = {};
      let sum = 0;
      for (const m of activeGroup.memberNames) {
        const share = rupeesToPaise(geCustomShares[m] || '0');
        if (share === null && (geCustomShares[m] || '0') !== '0') {
          setErrorMsg(`Invalid custom amount for ${m}.`);
          return;
        }
        const val = share ?? 0;
        customSharesPaise[m] = val;
        sum += val;
      }
      if (sum !== totalPaise) {
        setErrorMsg(`Custom shares (${formatINR(sum)}) must equal total (${formatINR(totalPaise)}).`);
        return;
      }
    }

    setBusy(true);
    try {
      await onAddGroupExpense({
        groupId: activeGroup.id,
        title: geTitle.trim(),
        paidBy: gePaidBy,
        totalPaise,
        splitMode: geSplitMode,
        customSharesPaise,
      });
      setGeTitle('');
      setGeAmount('');
      setGeCustomShares({});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not add group expense.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateGoalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const targetPaise = rupeesToPaise(goalTarget);
    if (!goalTitle.trim() || !targetPaise) {
      setErrorMsg('Enter goal title and valid target INR amount.');
      return;
    }
    setBusy(true);
    try {
      await onCreateGoal(goalTitle.trim(), targetPaise, goalDate);
      setGoalTitle('');
      setGoalTarget('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create savings goal.');
    } finally {
      setBusy(false);
    }
  };

  const getAvatarForName = (name: string) => {
    const lower = name.toLowerCase();
    if (lower.includes('priya')) return DEMO_AVATARS.priya;
    if (lower.includes('rohan')) return DEMO_AVATARS.rohan;
    return null;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Analytics & Money Tools</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track expenses, manage monthly budgets, split group bills, and grow savings goals
          </p>
        </div>

        <div className="inline-flex flex-wrap p-1 bg-slate-100 rounded-xl self-start">
          {(
            [
              { id: 'expenses', label: 'Expenses & Reports' },
              { id: 'budgets', label: 'Budgets' },
              { id: 'splits', label: 'Bill Splitting' },
              { id: 'goals', label: 'Savings Goals' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setSubTab(t.id);
                setErrorMsg(null);
              }}
              className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                subTab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700" role="alert">
          {errorMsg}
        </div>
      )}

      {/* SUBTAB 1: EXPENSES & REPORTS */}
      {subTab === 'expenses' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Reports & Chart */}
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-indigo-700" />
                  <h2 className="text-base font-semibold text-slate-900">Spending Breakdown</h2>
                </div>
                <div className="inline-flex p-1 bg-slate-100 rounded-lg self-start">
                  {(['daily', 'weekly', 'monthly'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setReportPeriod(p)}
                      className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                        reportPeriod === p ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-xs text-slate-500">Period Expenses</div>
                  <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                    {formatINR(totalPeriodSpend)}
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-xs text-slate-500">Period Income</div>
                  <div className="text-xl font-semibold font-mono tabular-nums text-emerald-700 mt-1">
                    {formatINR(totalPeriodIncome)}
                  </div>
                </div>
              </div>

              {categoryTotals.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  No expenses logged for this {reportPeriod} window yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {categoryTotals.map(([cat, amountPaise]) => {
                    const pct = totalPeriodSpend > 0 ? Math.round((amountPaise / totalPeriodSpend) * 100) : 0;
                    return (
                      <div key={cat}>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="font-medium text-slate-800">{cat}</span>
                          <span className="font-mono tabular-nums text-slate-600">
                            {formatINR(amountPaise)} · {pct}%
                          </span>
                        </div>
                        <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#0B1533] rounded-full"
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Add / Edit Expense Form */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6">
              <h2 className="text-base font-semibold text-slate-900 mb-4">
                {editingId ? 'Edit Record' : 'Log Expense or Income'}
              </h2>
              <form onSubmit={handleExpenseSubmit} className="space-y-3.5">
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
                  {(['expense', 'income'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setExpType(t);
                        setExpCategory(t === 'income' ? 'Income' : 'Food');
                      }}
                      className={`py-1.5 text-xs font-medium rounded-lg capitalize transition-colors ${
                        expType === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Title / Merchant</label>
                  <input
                    type="text"
                    required
                    value={expTitle}
                    onChange={(e) => {
                      const val = e.target.value;
                      setExpTitle(val);
                      if (expType === 'expense') {
                        setExpCategory(suggestCategory(val));
                      }
                    }}
                    placeholder="e.g. Zomato Dinner"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>

                {expType === 'expense' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Category (Auto-suggested)
                    </label>
                    <select
                      value={expCategory}
                      onChange={(e) => setExpCategory(e.target.value as TransactionCategory)}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white"
                    >
                      {EXPENSE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Amount (₹)</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      required
                      value={expAmount}
                      onChange={(e) => setExpAmount(e.target.value)}
                      placeholder="350"
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
                    <input
                      type="date"
                      required
                      value={expDate}
                      onChange={(e) => setExpDate(e.target.value)}
                      className="w-full h-10 px-2.5 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
                  <input
                    type="text"
                    value={expNotes}
                    onChange={(e) => setExpNotes(e.target.value)}
                    placeholder="Optional note"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm"
                  />
                </div>

                <div className="flex gap-2 pt-1">
                  {editingId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setExpTitle('');
                        setExpAmount('');
                        setExpNotes('');
                      }}
                      className="px-4 h-10 rounded-xl border border-slate-200 text-xs font-medium text-slate-700"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={busy}
                    className="flex-1 h-10 rounded-xl bg-indigo-700 text-white text-xs font-medium hover:bg-indigo-800 disabled:opacity-60"
                  >
                    {busy ? 'Saving...' : editingId ? 'Update Entry' : 'Save Entry'}
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* Expense Ledger Table */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6">
            <h2 className="text-base font-semibold text-slate-900 mb-4">Expense & Income Ledger</h2>
            {expenses.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">No expense entries recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {expenses.map((exp) => (
                  <div key={exp.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">{exp.title}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {exp.category} · {exp.expenseDate}
                        {exp.notes ? ` · ${exp.notes}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`text-sm font-mono tabular-nums font-medium ${
                          exp.type === 'income' ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {exp.type === 'income' ? '+' : '-'}
                        {formatINR(exp.amountPaise)}
                      </span>
                      <button
                        type="button"
                        aria-label="Edit expense"
                        onClick={() => {
                          setEditingId(exp.id);
                          setExpType(exp.type);
                          setExpTitle(exp.title);
                          setExpCategory(exp.category);
                          setExpAmount(String(exp.amountPaise / 100));
                          setExpDate(exp.expenseDate);
                          setExpNotes(exp.notes ?? '');
                        }}
                        className="p-2 rounded-lg text-slate-400 hover:text-indigo-700 hover:bg-slate-50"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Delete expense"
                        onClick={() => onDeleteExpense(exp.id)}
                        className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 2: MONTHLY BUDGETS */}
      {subTab === 'budgets' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Monthly Budgets ({monthKey})</h2>
              <span className="text-xs text-slate-500">{budgets.length} active caps</span>
            </div>

            {budgets.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                No monthly category budgets configured yet. Add one on the right.
              </p>
            ) : (
              <div className="space-y-4">
                {budgets.map((b) => {
                  const spent = monthlyCategorySpend[b.category] ?? 0;
                  const pct = Math.min(100, Math.round((spent / b.limitPaise) * 100));
                  const over = spent > b.limitPaise;
                  const near = !over && pct >= 80;
                  return (
                    <div key={b.id} className="p-4 rounded-xl border border-slate-200">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="text-sm font-semibold text-slate-900">{b.category}</span>
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-medium ${
                            over ? 'text-red-700' : near ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          {over ? <AlertCircle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                          <span>{over ? 'Over Budget' : near ? 'Near Limit' : 'On Track'}</span>
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            over ? 'bg-red-600' : near ? 'bg-amber-500' : 'bg-indigo-700'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-xs font-mono tabular-nums text-slate-600 mt-2">
                        <span>Spent: {formatINR(spent)}</span>
                        <span>Limit: {formatINR(b.limitPaise)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6">
            <h2 className="text-base font-semibold text-slate-900 mb-4">Set Category Budget</h2>
            <form onSubmit={handleBudgetSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                <select
                  value={budgetCat}
                  onChange={(e) => setBudgetCat(e.target.value as ExpenseCategory)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Monthly Limit (₹)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={budgetLimit}
                  onChange={(e) => setBudgetLimit(e.target.value)}
                  placeholder="7000"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono tabular-nums"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full h-10 rounded-xl bg-indigo-700 text-white text-xs font-medium hover:bg-indigo-800 disabled:opacity-60"
              >
                {busy ? 'Saving...' : 'Save Budget Cap'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* SUBTAB 3: SMART BILL SPLITTING */}
      {subTab === 'splits' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Friends & Create Group */}
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-2xl p-6">
                <div className="flex items-center gap-2 mb-3">
                  <UserPlus className="w-4 h-4 text-indigo-700" />
                  <h2 className="text-base font-semibold text-slate-900">Friends</h2>
                </div>
                <form onSubmit={handleAddFriendSubmit} className="space-y-2.5 mb-4">
                  <input
                    type="text"
                    required
                    value={friendName}
                    onChange={(e) => setFriendName(e.target.value)}
                    placeholder="Friend name"
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={friendUpi}
                      onChange={(e) => setFriendUpi(e.target.value)}
                      placeholder="friend@okaxis"
                      className="flex-1 h-9 px-3 rounded-xl border border-slate-200 text-xs font-mono"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-3 h-9 rounded-xl bg-slate-900 text-white text-xs font-medium"
                    >
                      Add
                    </button>
                  </div>
                </form>

                <div className="space-y-2">
                  {friends.map((f) => {
                    const av = getAvatarForName(f.name);
                    return (
                      <div key={f.id} className="flex items-center gap-2.5 text-xs py-1">
                        {av ? (
                          <img
                            src={av}
                            alt={f.name}
                            referrerPolicy="no-referrer"
                            className="w-7 h-7 rounded-full object-cover shrink-0"
                          />
                        ) : (
                          <div className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 font-semibold flex items-center justify-center shrink-0">
                            {f.name[0]}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 truncate">{f.name}</div>
                          <div className="text-[11px] font-mono text-slate-500 truncate">{f.upiHandle}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-6">
                <div className="flex items-center gap-2 mb-3">
                  <Users className="w-4 h-4 text-indigo-700" />
                  <h2 className="text-base font-semibold text-slate-900">Create Group</h2>
                </div>
                <form onSubmit={handleCreateGroupSubmit} className="space-y-3">
                  <input
                    type="text"
                    required
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    placeholder="Weekend Trip or Flatmates"
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs"
                  />
                  {friends.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] text-slate-500">Select members to include:</div>
                      {friends.map((f) => {
                        const checked = selectedFriendsForGroup.includes(f.name);
                        return (
                          <label key={f.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedFriendsForGroup([...selectedFriendsForGroup, f.name]);
                                } else {
                                  setSelectedFriendsForGroup(selectedFriendsForGroup.filter((n) => n !== f.name));
                                }
                              }}
                            />
                            <span>{f.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full h-9 rounded-xl bg-indigo-700 text-white text-xs font-medium hover:bg-indigo-800"
                  >
                    Create Split Group
                  </button>
                </form>
              </div>
            </div>

            {/* Active Group Details & Settlements */}
            <div className="lg:col-span-2 space-y-6">
              <div className="bg-white border border-slate-200 rounded-2xl p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <h2 className="text-base font-semibold text-slate-900">Group Splits & Balances</h2>
                  <div className="flex flex-wrap gap-1.5">
                    {groups.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => setActiveGroupId(g.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                          resolvedGroupId === g.id
                            ? 'bg-[#0B1533] text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {g.name}
                      </button>
                    ))}
                  </div>
                </div>

                {!activeGroup ? (
                  <p className="text-xs text-slate-500 py-8 text-center">
                    Create a split group on the left to start tracking shared expenses.
                  </p>
                ) : (
                  <div className="space-y-5">
                    {/* Net Balances Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {activeGroup.memberNames.map((member) => {
                        const bal = activeGroupBalances[member] ?? 0;
                        return (
                          <div
                            key={member}
                            className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between gap-3"
                          >
                            <div>
                              <div className="text-xs font-medium text-slate-900">{member}</div>
                              <div className="text-[11px] text-slate-500">
                                {bal > 0 ? 'Gets back' : bal < 0 ? 'Owes group' : 'Settled'}
                              </div>
                            </div>
                            <div className="text-right">
                              <div
                                className={`text-sm font-mono tabular-nums font-semibold ${
                                  bal > 0 ? 'text-emerald-700' : bal < 0 ? 'text-amber-700' : 'text-slate-600'
                                }`}
                              >
                                {bal >= 0 ? '+' : '-'}
                                {formatINR(Math.abs(bal))}
                              </div>
                              {bal < 0 && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    onCreateSettlement({
                                      groupId: activeGroup.id,
                                      fromName: member,
                                      toName: 'You',
                                      amountPaise: Math.abs(bal),
                                      verifyWithProvider: false,
                                    })
                                  }
                                  className="text-[11px] font-medium text-indigo-700 hover:underline mt-0.5"
                                >
                                  Request Settlement
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Add Group Expense */}
                    <form
                      onSubmit={handleGroupExpenseSubmit}
                      className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
                    >
                      <div className="text-xs font-semibold text-slate-900">Add Shared Group Expense</div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <input
                          type="text"
                          required
                          value={geTitle}
                          onChange={(e) => setGeTitle(e.target.value)}
                          placeholder="Dinner or cab fare"
                          className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs"
                        />
                        <select
                          value={gePaidBy}
                          onChange={(e) => setGePaidBy(e.target.value)}
                          className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                        >
                          {activeGroup.memberNames.map((m) => (
                            <option key={m} value={m}>
                              Paid by {m}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          inputMode="decimal"
                          required
                          value={geAmount}
                          onChange={(e) => setGeAmount(e.target.value)}
                          placeholder="Total ₹"
                          className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-mono tabular-nums"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex p-0.5 bg-white border border-slate-200 rounded-lg">
                          {(['equal', 'custom'] as const).map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setGeSplitMode(m)}
                              className={`px-2.5 py-1 text-[11px] font-medium rounded-md capitalize ${
                                geSplitMode === m ? 'bg-slate-900 text-white' : 'text-slate-600'
                              }`}
                            >
                              {m} split
                            </button>
                          ))}
                        </div>
                        <button
                          type="submit"
                          disabled={busy}
                          className="px-4 h-9 rounded-lg bg-indigo-700 text-white text-xs font-medium hover:bg-indigo-800"
                        >
                          Add Split Expense
                        </button>
                      </div>

                      {geSplitMode === 'custom' && (
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                          {activeGroup.memberNames.map((m) => (
                            <div key={m}>
                              <label className="block text-[11px] text-slate-600 mb-0.5">{m} (₹)</label>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={geCustomShares[m] ?? ''}
                                onChange={(e) =>
                                  setGeCustomShares({ ...geCustomShares, [m]: e.target.value })
                                }
                                placeholder="0"
                                className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </form>

                    {/* Group Expense History & Settlements */}
                    <div className="space-y-3">
                      <div className="text-xs font-semibold text-slate-900">Settlement History</div>
                      {settlements.filter((s) => s.groupId === activeGroup.id).length === 0 ? (
                        <p className="text-xs text-slate-500">No settlement requests yet for this group.</p>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {settlements
                            .filter((s) => s.groupId === activeGroup.id)
                            .map((s) => (
                              <div key={s.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                                <div>
                                  <span className="font-medium text-slate-900">
                                    {s.fromName} → {s.toName}
                                  </span>
                                  <span className="text-slate-500 ml-2 font-mono">{s.referenceId}</span>
                                </div>
                                <div className="flex items-center gap-3">
                                  <span className="font-mono font-medium text-slate-900">
                                    {formatINR(s.amountPaise)}
                                  </span>
                                  <span
                                    className={`font-medium ${
                                      s.status === 'Verified' ? 'text-emerald-700' : 'text-amber-700'
                                    }`}
                                  >
                                    {s.status}
                                  </span>
                                </div>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 4: SAVINGS GOALS */}
      {subTab === 'goals' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            {savingsGoals.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
                No savings goals created yet. Set your first target on the right.
              </div>
            ) : (
              savingsGoals.map((goal) => {
                const pct = Math.min(100, Math.round((goal.savedPaise / goal.targetPaise) * 100));
                const goalContribs = contributions.filter((c) => c.goalId === goal.id);
                return (
                  <div key={goal.id} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <PiggyBank className="w-4 h-4 text-indigo-700" />
                          <h3 className="text-base font-semibold text-slate-900">{goal.title}</h3>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">Target Date: {goal.targetDate}</p>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-sm font-semibold text-slate-900">{pct}%</div>
                        <div className="text-xs text-slate-500">
                          {formatINR(goal.savedPaise)} / {formatINR(goal.targetPaise)}
                        </div>
                      </div>
                    </div>

                    <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-indigo-700 rounded-full" style={{ width: `${pct}%` }} />
                    </div>

                    <div className="flex gap-2">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={contribAmounts[goal.id] ?? ''}
                        onChange={(e) => setContribAmounts({ ...contribAmounts, [goal.id]: e.target.value })}
                        placeholder="Contribution ₹"
                        className="flex-1 h-9 px-3 rounded-xl border border-slate-200 text-xs font-mono tabular-nums"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          const paise = rupeesToPaise(contribAmounts[goal.id] ?? '');
                          if (!paise) {
                            setErrorMsg('Enter a valid positive contribution amount.');
                            return;
                          }
                          setBusy(true);
                          try {
                            await onContributeGoal(goal.id, paise, 'Manual goal contribution');
                            setContribAmounts({ ...contribAmounts, [goal.id]: '' });
                          } catch (err) {
                            setErrorMsg(err instanceof Error ? err.message : 'Failed to contribute.');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-4 h-9 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 inline-flex items-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Funds</span>
                      </button>
                    </div>

                    {goalContribs.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 space-y-1.5">
                        <div className="text-[11px] font-medium text-slate-500">Recent Contributions</div>
                        {goalContribs.slice(0, 3).map((c) => (
                          <div key={c.id} className="flex justify-between text-xs text-slate-600">
                            <span>{c.note || 'Contribution'}</span>
                            <span className="font-mono text-emerald-700">+{formatINR(c.amountPaise)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 self-start">
            <h2 className="text-base font-semibold text-slate-900 mb-4">New Savings Goal</h2>
            <form onSubmit={handleCreateGoalSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Goal Title</label>
                <input
                  type="text"
                  required
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  placeholder="Emergency Fund or Bike Upgrade"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Target Amount (₹)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={goalTarget}
                  onChange={(e) => setGoalTarget(e.target.value)}
                  placeholder="50000"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Target Date</label>
                <input
                  type="date"
                  required
                  value={goalDate}
                  onChange={(e) => setGoalDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full h-10 rounded-xl bg-indigo-700 text-white text-xs font-medium hover:bg-indigo-800"
              >
                Create Goal
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
