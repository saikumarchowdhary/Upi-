import crypto from 'node:crypto';
import {
  type AuditLogEntry,
  type Budget,
  type Expense,
  type Friend,
  type GroupExpense,
  type SavingsContribution,
  type SavingsGoal,
  type Settlement,
  type SplitGroup,
  type Transaction,
  type UserProfile,
  currentMonthKey,
} from '../src/shared/types.ts';
import { DEMO_AVATARS, buildDemoSeedBundle } from '../src/shared/seedData.ts';
import { hashPassword, verifyPassword } from './security.ts';

interface StoredUser {
  uid: string;
  email: string;
  passwordHash: string;
  role: 'user' | 'admin';
  isDemo: boolean;
  isVerified: boolean;
  profile: UserProfile;
  transactions: Transaction[];
  expenses: Expense[];
  budgets: Budget[];
  savingsGoals: SavingsGoal[];
  contributions: SavingsContribution[];
  friends: Friend[];
  groups: SplitGroup[];
  groupExpenses: GroupExpense[];
  settlements: Settlement[];
}

interface PendingOtpRecord {
  email: string;
  otpCode: string;
  expiresAt: number;
  purpose: 'register' | 'reset';
}

class DemoAndLocalAccountStore {
  private readonly usersByEmail = new Map<string, StoredUser>();
  private readonly usersByUid = new Map<string, StoredUser>();
  private readonly pendingOtps = new Map<string, PendingOtpRecord>();
  private readonly auditLogs: AuditLogEntry[] = [];

  constructor() {
    this.seedDemoAccount();
  }

  private seedDemoAccount() {
    const uid = 'demo_smartpay_user';
    const email = 'demo@upismartpay.com';
    const bundle = buildDemoSeedBundle(uid);

    const profile: UserProfile = {
      uid,
      email,
      displayName: 'Aarav Sharma (Demo)',
      upiHandle: 'aarav.demo@upismartpay',
      demoWalletBalancePaise: 4285000, // ₹42,850.00 simulated demo wallet
      monthlyIncomePaise: 8500000, // ₹85,000.00
      avatarUrl: DEMO_AVATARS.primary,
      notificationsEnabled: true,
      privacyShareAnalytics: true,
      seededDemoData: true,
      isDemo: true,
    };

    const user: StoredUser = {
      uid,
      email,
      passwordHash: hashPassword('Demo@12345'),
      role: 'user',
      isDemo: true,
      isVerified: true,
      profile,
      transactions: bundle.transactions,
      expenses: bundle.expenses,
      budgets: bundle.budgets,
      savingsGoals: bundle.savingsGoals,
      contributions: bundle.contributions,
      friends: bundle.friends,
      groups: bundle.groups,
      groupExpenses: bundle.groupExpenses,
      settlements: bundle.settlements,
    };

    this.usersByEmail.set(email, user);
    this.usersByUid.set(uid, user);
  }

  logAudit(userId: string, action: string, resourceType: string, resourceId: string) {
    this.auditLogs.unshift({
      id: `aud_${crypto.randomUUID().slice(0, 8)}`,
      userId,
      action,
      resourceType,
      resourceId,
      createdAt: new Date().toISOString(),
    });
    if (this.auditLogs.length > 500) {
      this.auditLogs.pop();
    }
  }

  getAuditLogs(userId: string): AuditLogEntry[] {
    return this.auditLogs.filter((a) => a.userId === userId).slice(0, 25);
  }

  requestDevOtp(email: string, purpose: 'register' | 'reset'): { devMockOtp: string } {
    const normalized = email.trim().toLowerCase();
    const otpCode = String(crypto.randomInt(100000, 999999));
    this.pendingOtps.set(`${purpose}:${normalized}`, {
      email: normalized,
      otpCode,
      expiresAt: Date.now() + 10 * 60 * 1000,
      purpose,
    });
    return { devMockOtp: otpCode };
  }

  verifyDevOtp(email: string, otpCode: string, purpose: 'register' | 'reset'): boolean {
    const normalized = email.trim().toLowerCase();
    const key = `${purpose}:${normalized}`;
    const record = this.pendingOtps.get(key);
    if (!record || record.expiresAt < Date.now()) {
      return false;
    }
    if (record.otpCode !== otpCode.trim()) {
      return false;
    }
    this.pendingOtps.delete(key);
    return true;
  }

  registerUser(params: { email: string; password: string; displayName: string; upiHandle?: string }): StoredUser {
    const email = params.email.trim().toLowerCase();
    if (this.usersByEmail.has(email)) {
      throw new Error('An account with this email already exists.');
    }

    const uid = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
    const cleanHandle = (params.upiHandle || email.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, '') + '@upismartpay').toLowerCase();

    const profile: UserProfile = {
      uid,
      email,
      displayName: params.displayName.trim(),
      upiHandle: cleanHandle,
      demoWalletBalancePaise: 2500000, // ₹25,000 simulated starter wallet
      monthlyIncomePaise: 0,
      avatarUrl: DEMO_AVATARS.primary,
      notificationsEnabled: true,
      privacyShareAnalytics: true,
      seededDemoData: false,
      isDemo: false,
    };

    const user: StoredUser = {
      uid,
      email,
      passwordHash: hashPassword(params.password),
      role: 'user',
      isDemo: false,
      isVerified: true,
      profile,
      transactions: [],
      expenses: [],
      budgets: [],
      savingsGoals: [],
      contributions: [],
      friends: [],
      groups: [],
      groupExpenses: [],
      settlements: [],
    };

    this.usersByEmail.set(email, user);
    this.usersByUid.set(uid, user);
    this.logAudit(uid, 'USER_REGISTERED', 'users', uid);
    return user;
  }

  authenticate(email: string, password: string): StoredUser | null {
    const normalized = email.trim().toLowerCase();
    const user = this.usersByEmail.get(normalized);
    if (!user) return null;
    if (!verifyPassword(password, user.passwordHash)) return null;
    this.logAudit(user.uid, 'USER_LOGIN', 'session', user.uid);
    return user;
  }

  resetPassword(email: string, otpCode: string, newPassword: string): boolean {
    const normalized = email.trim().toLowerCase();
    const user = this.usersByEmail.get(normalized);
    if (!user) return false;
    if (!this.verifyDevOtp(normalized, otpCode, 'reset')) {
      return false;
    }
    user.passwordHash = hashPassword(newPassword);
    this.logAudit(user.uid, 'PASSWORD_RESET', 'users', user.uid);
    return true;
  }

  getUser(uid: string): StoredUser | null {
    return this.usersByUid.get(uid) ?? null;
  }

  seedUserWorkspace(uid: string): StoredUser | null {
    const user = this.getUser(uid);
    if (!user) return null;
    if (user.profile.seededDemoData) return user;
    const bundle = buildDemoSeedBundle(uid);
    user.transactions = bundle.transactions;
    user.expenses = bundle.expenses;
    user.budgets = bundle.budgets;
    user.savingsGoals = bundle.savingsGoals;
    user.contributions = bundle.contributions;
    user.friends = bundle.friends;
    user.groups = bundle.groups;
    user.groupExpenses = bundle.groupExpenses;
    user.settlements = bundle.settlements;
    user.profile.monthlyIncomePaise = 8500000;
    user.profile.demoWalletBalancePaise = 4285000;
    user.profile.seededDemoData = true;
    this.logAudit(uid, 'SEED_DEMO_DATA', 'workspace', uid);
    return user;
  }

  getDashboardSummary(uid: string) {
    const user = this.getUser(uid);
    if (!user) return null;

    const currentMonth = currentMonthKey();
    const totalSpentExpenses = user.expenses
      .filter((e) => e.type === 'expense')
      .reduce((sum, e) => sum + e.amountPaise, 0);

    const totalIncomeEntries = user.expenses
      .filter((e) => e.type === 'income')
      .reduce((sum, e) => sum + e.amountPaise, 0);

    const categorySpend: Record<string, number> = {};
    for (const exp of user.expenses) {
      if (exp.type === 'expense') {
        categorySpend[exp.category] = (categorySpend[exp.category] ?? 0) + exp.amountPaise;
      }
    }

    return {
      profile: user.profile,
      currentMonth,
      totalSpentPaise: totalSpentExpenses,
      monthlyIncomePaise: Math.max(user.profile.monthlyIncomePaise, totalIncomeEntries),
      categorySpend,
      recentTransactions: user.transactions.slice(0, 6),
      budgets: user.budgets,
      savingsGoals: user.savingsGoals,
    };
  }
}

export const demoStore = new DemoAndLocalAccountStore();
