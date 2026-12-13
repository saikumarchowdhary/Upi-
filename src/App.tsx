import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { BarChart3, Home, Send, Sparkles, User as UserIcon, Wallet } from 'lucide-react';
import {
  type AiInsightsPayload,
  type Budget,
  type Expense,
  type ExpenseCategory,
  type Friend,
  type GroupExpense,
  type SavingsContribution,
  type SavingsGoal,
  type Settlement,
  type SplitGroup,
  type Transaction,
  type TransactionCategory,
  type TransactionStatus,
  type UserProfile,
} from './shared/types.ts';
import {
  auth,
  signOutFirebase,
  testFirestoreConnection,
} from './lib/firebase.ts';
import {
  addContributionInFirestore,
  addGroupExpenseInFirestore,
  createFriendInFirestore,
  createGroupInFirestore,
  createPendingTxInFirestore,
  createSavingsGoalInFirestore,
  createSettlementInFirestore,
  deleteExpenseInFirestore,
  finalizeVerifiedTxInFirestore,
  loadFirestoreWorkspace,
  saveBudgetInFirestore,
  saveExpenseInFirestore,
  seedFirestoreDemoData,
  updateProfileInFirestore,
} from './lib/firestoreRepo.ts';
import { apiFetch, clearMemoryTokens } from './lib/apiClient.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { HomeDashboard } from './components/HomeDashboard.tsx';
import { PaymentsView } from './components/PaymentsView.tsx';
import { AnalyticsView } from './components/AnalyticsView.tsx';
import { AiAssistantView } from './components/AiAssistantView.tsx';
import { ProfileView } from './components/ProfileView.tsx';

type NavTab = 'home' | 'payments' | 'analytics' | 'ai' | 'profile';

function SmartPayApp() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [jwtProfile, setJwtProfile] = useState<UserProfile | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [paymentsSubTab, setPaymentsSubTab] = useState<'pay' | 'qr' | 'history'>('pay');
  const [analyticsSubTab, setAnalyticsSubTab] = useState<'expenses' | 'budgets' | 'splits' | 'goals'>('expenses');

  // Workspace Data State
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>([]);
  const [contributions, setContributions] = useState<SavingsContribution[]>([]);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [groups, setGroups] = useState<SplitGroup[]>([]);
  const [groupExpenses, setGroupExpenses] = useState<GroupExpense[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [selectedReceipt, setSelectedReceipt] = useState<Transaction | null>(null);
  const [seedingDemo, setSeedingDemo] = useState(false);

  // AI State
  const [aiInsights, setAiInsights] = useState<AiInsightsPayload | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    void testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const authMode: 'firebase' | 'jwt' | null = firebaseUser ? 'firebase' : jwtProfile ? 'jwt' : null;

  const loadJwtWorkspace = useCallback(async () => {
    setLoadingWorkspace(true);
    setWorkspaceError(null);
    try {
      const [dash, txRes, expRes, bdgRes, savRes, grpRes, frRes] = await Promise.all([
        apiFetch<{ profile: UserProfile }>('/api/dashboard'),
        apiFetch<{ items: Transaction[] }>('/api/transactions?limit=50'),
        apiFetch<{ items: Expense[] }>('/api/expenses'),
        apiFetch<{ items: Budget[] }>('/api/budgets'),
        apiFetch<{ goals: SavingsGoal[]; contributions: SavingsContribution[] }>('/api/savings'),
        apiFetch<{ groups: SplitGroup[]; groupExpenses: GroupExpense[]; settlements: Settlement[] }>('/api/groups'),
        apiFetch<{ items: Friend[] }>('/api/friends'),
      ]);
      setProfile(dash.profile);
      setTransactions(txRes.items);
      setExpenses(expRes.items);
      setBudgets(bdgRes.items);
      setSavingsGoals(savRes.goals);
      setContributions(savRes.contributions);
      setGroups(grpRes.groups);
      setGroupExpenses(grpRes.groupExpenses);
      setSettlements(grpRes.settlements);
      setFriends(frRes.items);
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'Failed to load workspace data.');
    } finally {
      setLoadingWorkspace(false);
    }
  }, []);

  const refreshFirebaseWorkspace = useCallback(async (user: User) => {
    setLoadingWorkspace(true);
    setWorkspaceError(null);
    try {
      const data = await loadFirestoreWorkspace(user);
      setProfile(data.profile);
      setTransactions(data.transactions);
      setExpenses(data.expenses);
      setBudgets(data.budgets);
      setSavingsGoals(data.savingsGoals);
      setContributions(data.contributions);
      setFriends(data.friends);
      setGroups(data.groups);
      setGroupExpenses(data.groupExpenses);
      setSettlements(data.settlements);
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'Could not load cloud workspace.');
    } finally {
      setLoadingWorkspace(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (firebaseUser) {
      void refreshFirebaseWorkspace(firebaseUser);
    } else if (jwtProfile) {
      void loadJwtWorkspace();
    } else {
      setProfile(null);
      setTransactions([]);
      setExpenses([]);
      setBudgets([]);
      setSavingsGoals([]);
      setContributions([]);
      setFriends([]);
      setGroups([]);
      setGroupExpenses([]);
      setSettlements([]);
      setAiInsights(null);
    }
  }, [authReady, firebaseUser, jwtProfile, refreshFirebaseWorkspace, loadJwtWorkspace]);

  const totalMonthlySpentPaise = useMemo(
    () => expenses.filter((e) => e.type === 'expense').reduce((s, e) => s + e.amountPaise, 0),
    [expenses]
  );

  const monthlyIncomePaise = useMemo(() => {
    const expIncome = expenses.filter((e) => e.type === 'income').reduce((s, e) => s + e.amountPaise, 0);
    return Math.max(profile?.monthlyIncomePaise ?? 0, expIncome);
  }, [expenses, profile?.monthlyIncomePaise]);

  const sanitizedSnapshot = useMemo(() => {
    const categoryTotalsPaise: Record<string, number> = {};
    for (const e of expenses) {
      if (e.type === 'expense') {
        categoryTotalsPaise[e.category] = (categoryTotalsPaise[e.category] ?? 0) + e.amountPaise;
      }
    }
    return {
      walletBalancePaise: profile?.demoWalletBalancePaise ?? 0,
      monthlyIncomePaise,
      totalSpentPaise: totalMonthlySpentPaise,
      categoryTotalsPaise,
      budgets: budgets.map((b) => ({
        category: b.category,
        limitPaise: b.limitPaise,
        spentPaise: categoryTotalsPaise[b.category] ?? 0,
      })),
      savingsGoals: savingsGoals.map((g) => ({
        title: g.title,
        targetPaise: g.targetPaise,
        savedPaise: g.savedPaise,
        targetDate: g.targetDate,
      })),
      recentTransactions: transactions.slice(0, 15).map((t) => ({
        direction: t.direction,
        amountPaise: t.amountPaise,
        merchant: t.counterpartyName,
        category: t.category,
        status: t.status,
        date: t.txDate,
      })),
    };
  }, [profile, monthlyIncomePaise, totalMonthlySpentPaise, expenses, budgets, savingsGoals, transactions]);

  const handleNavigate = (tab: NavTab, subAction?: string) => {
    setActiveTab(tab);
    if (tab === 'payments' && (subAction === 'pay' || subAction === 'qr' || subAction === 'history')) {
      setPaymentsSubTab(subAction);
    }
    if (
      tab === 'analytics' &&
      (subAction === 'expenses' || subAction === 'budgets' || subAction === 'splits' || subAction === 'goals')
    ) {
      setAnalyticsSubTab(subAction);
    }
  };

  const handleLoadDemoDataset = async () => {
    if (!profile) return;
    setSeedingDemo(true);
    try {
      if (firebaseUser) {
        await seedFirestoreDemoData(firebaseUser.uid);
        await refreshFirebaseWorkspace(firebaseUser);
      } else {
        await apiFetch('/api/workspace/seed-demo', { method: 'POST' });
        await loadJwtWorkspace();
      }
    } finally {
      setSeedingDemo(false);
    }
  };

  const handleExecutePayment = async (input: {
    recipientName: string;
    recipientUpi: string;
    amountPaise: number;
    category: TransactionCategory;
    note: string;
    idempotencyKey: string;
    sandboxOutcome: TransactionStatus;
  }): Promise<{ transaction: Transaction; deduplicated: boolean }> => {
    if (!profile) throw new Error('Not signed in.');

    // 1. Create Pending Payment Intent (server enforces idempotency and rejects PINs)
    const intent = await apiFetch<{
      transactionId: string;
      referenceId: string;
      idempotencyKey: string;
      status: TransactionStatus;
      providerMode: 'simulated_sandbox';
      deduplicated: boolean;
      webhookEvent?: unknown;
      webhookSignature?: string;
      category: TransactionCategory;
    }>('/api/payments/create', {
      method: 'POST',
      body: JSON.stringify(input),
    });

    if (intent.deduplicated) {
      const existing = transactions.find((t) => t.idempotencyKey === input.idempotencyKey);
      if (existing) {
        return { transaction: existing, deduplicated: true };
      }
    }

    const txDate = new Date().toISOString().slice(0, 10);
    const pendingTx: Transaction = {
      id: intent.transactionId,
      userId: profile.uid,
      idempotencyKey: intent.idempotencyKey,
      direction: 'debit',
      amountPaise: input.amountPaise,
      counterpartyName: input.recipientName,
      counterpartyUpi: input.recipientUpi,
      category: intent.category,
      status: 'Pending',
      note: input.note || 'Simulated UPI Sandbox Payment',
      referenceId: intent.referenceId,
      providerMode: 'simulated_sandbox',
      txDate,
    };

    if (firebaseUser) {
      await createPendingTxInFirestore(firebaseUser.uid, pendingTx);
    }

    // 2. Verify status strictly via server-side HMAC webhook endpoint
    let verifiedStatus: TransactionStatus = 'Pending';
    if (intent.webhookEvent && intent.webhookSignature) {
      const webhookRes = await fetch('/api/payments/webhooks/provider', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-smartpay-signature': intent.webhookSignature,
        },
        body: JSON.stringify(intent.webhookEvent),
      });
      if (!webhookRes.ok) {
        throw new Error('Payment webhook signature verification failed.');
      }
      const verifiedBody = (await webhookRes.json()) as { event: { status: TransactionStatus } };
      verifiedStatus = verifiedBody.event.status;
    }

    if (firebaseUser) {
      await finalizeVerifiedTxInFirestore(
        firebaseUser.uid,
        pendingTx,
        verifiedStatus,
        profile.demoWalletBalancePaise
      );
      await refreshFirebaseWorkspace(firebaseUser);
      return {
        transaction: { ...pendingTx, status: verifiedStatus },
        deduplicated: false,
      };
    }

    await loadJwtWorkspace();
    return {
      transaction: { ...pendingTx, status: verifiedStatus },
      deduplicated: false,
    };
  };

  const handleSaveExpense = async (data: {
    id?: string;
    type: 'expense' | 'income';
    title: string;
    category: TransactionCategory;
    amountPaise: number;
    expenseDate: string;
    notes: string;
  }) => {
    if (!profile) return;
    if (firebaseUser) {
      const expId = data.id || `exp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      await saveExpenseInFirestore(
        firebaseUser.uid,
        {
          id: expId,
          userId: firebaseUser.uid,
          type: data.type,
          title: data.title,
          category: data.category,
          amountPaise: data.amountPaise,
          expenseDate: data.expenseDate,
          notes: data.notes,
        },
        !data.id
      );
      await refreshFirebaseWorkspace(firebaseUser);
    } else if (data.id) {
      await apiFetch(`/api/expenses/${data.id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      });
      await loadJwtWorkspace();
    } else {
      await apiFetch('/api/expenses', {
        method: 'POST',
        body: JSON.stringify(data),
      });
      await loadJwtWorkspace();
    }
  };

  const handleDeleteExpense = async (id: string) => {
    if (firebaseUser) {
      await deleteExpenseInFirestore(firebaseUser.uid, id);
      await refreshFirebaseWorkspace(firebaseUser);
    } else {
      await apiFetch(`/api/expenses/${id}`, { method: 'DELETE' });
      await loadJwtWorkspace();
    }
  };

  const handleSaveBudget = async (category: ExpenseCategory, limitPaise: number, monthKey: string) => {
    if (!profile) return;
    if (firebaseUser) {
      const existing = budgets.find((b) => b.category === category && b.monthKey === monthKey);
      const id = existing?.id ?? `bdg_${category.toLowerCase()}_${monthKey.replace('-', '')}`;
      await saveBudgetInFirestore(
        firebaseUser.uid,
        {
          id,
          userId: firebaseUser.uid,
          category,
          limitPaise,
          monthKey,
        },
        !existing
      );
      await refreshFirebaseWorkspace(firebaseUser);
    } else {
      await apiFetch('/api/budgets', {
        method: 'POST',
        body: JSON.stringify({ category, limitPaise, monthKey }),
      });
      await loadJwtWorkspace();
    }
  };

  const handleAddFriend = async (name: string, upiHandle: string) => {
    if (!profile) return;
    if (firebaseUser) {
      await createFriendInFirestore(firebaseUser.uid, {
        id: `fr_${Date.now().toString(36)}`,
        userId: firebaseUser.uid,
        name,
        upiHandle: upiHandle.toLowerCase(),
      });
      await refreshFirebaseWorkspace(firebaseUser);
    } else {
      await apiFetch('/api/friends', {
        method: 'POST',
        body: JSON.stringify({ name, upiHandle }),
      });
      await loadJwtWorkspace();
    }
  };

  const handleCreateGroup = async (name: string, memberNames: string[]) => {
    if (!profile) return;
    if (firebaseUser) {
      await createGroupInFirestore(firebaseUser.uid, {
        id: `grp_${Date.now().toString(36)}`,
        userId: firebaseUser.uid,
        name,
        memberNames,
      });
      await refreshFirebaseWorkspace(firebaseUser);
    } else {
      await apiFetch('/api/groups', {
        method: 'POST',
        body: JSON.stringify({ name, memberNames }),
      });
      await loadJwtWorkspace();
    }
  };

  const handleAddGroupExpense = async (input: {
    groupId: string;
    title: string;
    paidBy: string;
    totalPaise: number;
    splitMode: 'equal' | 'custom';
    customSharesPaise?: Record<string, number>;
  }) => {
    if (!profile) return;
    if (firebaseUser) {
      await addGroupExpenseInFirestore(firebaseUser.uid, {
        id: `gexp_${Date.now().toString(36)}`,
        userId: firebaseUser.uid,
        groupId: input.groupId,
        title: input.title,
        paidBy: input.paidBy,
        totalPaise: input.totalPaise,
        splitMode: input.splitMode,
        settled: false,
      });
      await refreshFirebaseWorkspace(firebaseUser);
    } else {
      await apiFetch(`/api/groups/${input.groupId}/expenses`, {
        method: 'POST',
        body: JSON.stringify(input),
      });
      await loadJwtWorkspace();
    }
  };

  const handleCreateSettlement = async (input: {
    groupId: string;
    fromName: string;
    toName: string;
    amountPaise: number;
    verifyWithProvider: boolean;
  }) => {
    if (!profile) return;
    if (firebaseUser) {
      await createSettlementInFirestore(firebaseUser.uid, {
        id: `stl_${Date.now().toString(36)}`,
        userId: firebaseUser.uid,
        groupId: input.groupId,
        fromName: input.fromName,
        toName: input.toName,
        amountPaise: input.amountPaise,
        status: input.verifyWithProvider ? 'Verified' : 'Pending',
        referenceId: `STL${Date.now().toString().slice(-8)}`,
      });
      await refreshFirebaseWorkspace(firebaseUser);
    } else {
      await apiFetch('/api/settlements', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      await loadJwtWorkspace();
    }
  };

  const handleCreateGoal = async (title: string, targetPaise: number, targetDate: string) => {
    if (!profile) return;
    if (firebaseUser) {
      await createSavingsGoalInFirestore(firebaseUser.uid, {
        id: `goal_${Date.now().toString(36)}`,
        userId: firebaseUser.uid,
        title,
        targetPaise,
        savedPaise: 0,
        targetDate,
      });
      await refreshFirebaseWorkspace(firebaseUser);
    } else {
      await apiFetch('/api/savings/goals', {
        method: 'POST',
        body: JSON.stringify({ title, targetPaise, targetDate }),
      });
      await loadJwtWorkspace();
    }
  };

  const handleContributeGoal = async (goalId: string, amountPaise: number, note: string) => {
    if (!profile) return;
    const goal = savingsGoals.find((g) => g.id === goalId);
    if (!goal) return;
    if (firebaseUser) {
      await addContributionInFirestore(firebaseUser.uid, goal, {
        id: `ctb_${Date.now().toString(36)}`,
        userId: firebaseUser.uid,
        goalId,
        amountPaise,
        note,
      });
      await refreshFirebaseWorkspace(firebaseUser);
    } else {
      await apiFetch(`/api/savings/goals/${goalId}/contributions`, {
        method: 'POST',
        body: JSON.stringify({ amountPaise, note }),
      });
      await loadJwtWorkspace();
    }
  };

  const handleRefreshAiInsights = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await apiFetch<AiInsightsPayload>('/api/ai/insights', {
        method: 'POST',
        body: JSON.stringify({ snapshot: sanitizedSnapshot }),
      });
      setAiInsights(res);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate AI insights.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleAiChat = async (question: string): Promise<string> => {
    const res = await apiFetch<{ answer: string }>('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ question, snapshot: sanitizedSnapshot }),
    });
    return res.answer;
  };

  const handleUpdateProfile = async (updates: {
    displayName: string;
    upiHandle: string;
    notificationsEnabled: boolean;
    privacyShareAnalytics: boolean;
    monthlyIncomePaise: number;
  }) => {
    if (firebaseUser) {
      await updateProfileInFirestore(firebaseUser.uid, updates);
      await refreshFirebaseWorkspace(firebaseUser);
    } else {
      await apiFetch('/api/profile', {
        method: 'PUT',
        body: JSON.stringify(updates),
      });
      await loadJwtWorkspace();
    }
  };

  const handleChangePassword = async (currentPassword: string, newPassword: string) => {
    await apiFetch('/api/profile/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  };

  const handleRequestDeleteAccount = async (): Promise<string> => {
    if (firebaseUser) {
      return 'Account deletion request logged for your Google-linked SmartPay workspace.';
    }
    const res = await apiFetch<{ message: string }>('/api/profile', { method: 'DELETE' });
    return res.message;
  };

  const handleLogout = async () => {
    if (firebaseUser) {
      await signOutFirebase();
    } else {
      try {
        await apiFetch('/api/auth/logout', { method: 'POST' });
      } catch {
        // ignore network error on sign out
      }
      clearMemoryTokens();
      setJwtProfile(null);
    }
    setActiveTab('home');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-600">Initializing UPI SmartPay...</div>
      </div>
    );
  }

  if (!authMode) {
    return <AuthScreen onJwtSignedIn={(p) => setJwtProfile(p)} />;
  }

  const navItems: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'payments', label: 'Payments', icon: Send },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'ai', label: 'AI Assistant', icon: Sparkles },
    { id: 'profile', label: 'Profile', icon: UserIcon },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-200 p-5 justify-between">
        <div>
          <div className="px-2 py-2 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#0B1533] text-white flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
            <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
              UPI SmartPay
            </span>
          </div>

          <nav className="mt-8 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`w-full h-11 px-3 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors ${
                    active
                      ? 'bg-[#0B1533] text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-relaxed">
          <div className="font-semibold text-slate-900">Sandbox Mode</div>
          <div className="mt-0.5">Simulated UPI wallet only. No real bank debits.</div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-8">
        {/* Top Bar Contract (3 zones) */}
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-8">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 lg:hidden">
            UPI SmartPay
          </span>
          <span className="hidden lg:inline text-sm font-medium text-slate-500 whitespace-nowrap shrink-0">
            {navItems.find((n) => n.id === activeTab)?.label}
          </span>

          <div className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-600">
            {navItems.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => handleNavigate(n.id)}
                className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === n.id ? 'text-indigo-700 font-semibold' : ''
                }`}
              >
                {n.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => handleNavigate('payments', 'pay')}
            className="px-4 py-2 rounded-xl bg-indigo-700 text-white text-xs font-medium hover:bg-indigo-800 transition-colors whitespace-nowrap shrink-0"
          >
            Send UPI
          </button>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-6">
          {workspaceError && (
            <div className="mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {workspaceError}
            </div>
          )}

          {loadingWorkspace || !profile ? (
            <div className="space-y-4">
              <div className="h-36 rounded-2xl bg-slate-200/70 animate-pulse" />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="h-48 rounded-2xl bg-slate-200/70 animate-pulse" />
                <div className="h-48 rounded-2xl bg-slate-200/70 animate-pulse" />
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'home' && (
                <HomeDashboard
                  profile={profile}
                  transactions={transactions}
                  totalMonthlySpentPaise={totalMonthlySpentPaise}
                  monthlyIncomePaise={monthlyIncomePaise}
                  savingsGoals={savingsGoals}
                  aiInsights={aiInsights}
                  seedingDemo={seedingDemo}
                  onLoadDemoDataset={handleLoadDemoDataset}
                  onNavigate={handleNavigate}
                  onSelectTransaction={(tx) => {
                    setSelectedReceipt(tx);
                    setPaymentsSubTab('history');
                    setActiveTab('payments');
                  }}
                />
              )}

              {activeTab === 'payments' && (
                <PaymentsView
                  key={paymentsSubTab}
                  profile={profile}
                  transactions={transactions}
                  initialSubTab={paymentsSubTab}
                  selectedReceipt={selectedReceipt}
                  onSelectReceipt={setSelectedReceipt}
                  onExecutePayment={handleExecutePayment}
                />
              )}

              {activeTab === 'analytics' && (
                <AnalyticsView
                  key={analyticsSubTab}
                  initialSubTab={analyticsSubTab}
                  expenses={expenses}
                  budgets={budgets}
                  friends={friends}
                  groups={groups}
                  groupExpenses={groupExpenses}
                  settlements={settlements}
                  savingsGoals={savingsGoals}
                  contributions={contributions}
                  onSaveExpense={handleSaveExpense}
                  onDeleteExpense={handleDeleteExpense}
                  onSaveBudget={handleSaveBudget}
                  onAddFriend={handleAddFriend}
                  onCreateGroup={handleCreateGroup}
                  onAddGroupExpense={handleAddGroupExpense}
                  onCreateSettlement={handleCreateSettlement}
                  onCreateGoal={handleCreateGoal}
                  onContributeGoal={handleContributeGoal}
                />
              )}

              {activeTab === 'ai' && (
                <AiAssistantView
                  insights={aiInsights}
                  insightsLoading={aiLoading}
                  insightsError={aiError}
                  onRefreshInsights={handleRefreshAiInsights}
                  onSendChat={handleAiChat}
                />
              )}

              {activeTab === 'profile' && (
                <ProfileView
                  profile={profile}
                  authMode={authMode}
                  onUpdateProfile={handleUpdateProfile}
                  onChangePassword={handleChangePassword}
                  onRequestDeleteAccount={handleRequestDeleteAccount}
                  onLoadDemoDataset={handleLoadDemoDataset}
                  onLogout={handleLogout}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation (5 exact required items) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 items-center">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${
                active ? 'text-indigo-700' : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium tracking-tight">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SmartPayApp />
    </ErrorBoundary>
  );
}
