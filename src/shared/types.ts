export const EXPENSE_CATEGORIES = [
  'Food',
  'Shopping',
  'Travel',
  'Entertainment',
  'Bills',
  'Healthcare',
  'Education',
  'Other',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export type TransactionCategory = ExpenseCategory | 'Income';
export type TransactionStatus = 'Pending' | 'Successful' | 'Failed' | 'Reversed';
export type TransactionDirection = 'debit' | 'credit';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  upiHandle: string;
  demoWalletBalancePaise: number;
  monthlyIncomePaise: number;
  avatarUrl?: string;
  notificationsEnabled: boolean;
  privacyShareAnalytics: boolean;
  seededDemoData: boolean;
  isDemo?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Transaction {
  id: string;
  userId: string;
  idempotencyKey: string;
  direction: TransactionDirection;
  amountPaise: number;
  counterpartyName: string;
  counterpartyUpi: string;
  category: TransactionCategory;
  status: TransactionStatus;
  note?: string;
  referenceId: string;
  providerMode: 'simulated_sandbox';
  txDate: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Expense {
  id: string;
  userId: string;
  type: 'expense' | 'income';
  title: string;
  category: TransactionCategory;
  amountPaise: number;
  expenseDate: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Budget {
  id: string;
  userId: string;
  category: ExpenseCategory;
  limitPaise: number;
  monthKey: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SavingsGoal {
  id: string;
  userId: string;
  title: string;
  targetPaise: number;
  savedPaise: number;
  targetDate: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SavingsContribution {
  id: string;
  userId: string;
  goalId: string;
  amountPaise: number;
  note?: string;
  createdAt?: unknown;
}

export interface SplitGroup {
  id: string;
  userId: string;
  name: string;
  memberNames: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GroupExpense {
  id: string;
  userId: string;
  groupId: string;
  title: string;
  paidBy: string;
  totalPaise: number;
  splitMode: 'equal' | 'custom';
  customSharesPaise?: Record<string, number>;
  settled: boolean;
  createdAt?: unknown;
}

export interface Settlement {
  id: string;
  userId: string;
  groupId: string;
  fromName: string;
  toName: string;
  amountPaise: number;
  status: 'Pending' | 'Verified';
  referenceId: string;
  createdAt?: unknown;
}

export interface Friend {
  id: string;
  userId: string;
  name: string;
  upiHandle: string;
  createdAt?: unknown;
}

export interface AiInsightItem {
  title: string;
  detail: string;
  category: string;
  impactLevel: 'high' | 'medium' | 'low';
}

export interface AiInsightsPayload {
  summary: string;
  topCategory: string;
  recommendedMonthlySavingsPaise: number;
  insights: AiInsightItem[];
  disclaimer: string;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

export interface AuditLogEntry {
  id: string;
  userId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  createdAt: string;
}

export function formatINR(paise: number): string {
  const safePaise = Number.isFinite(paise) ? Math.round(paise) : 0;
  const rupees = safePaise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: safePaise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

export function rupeesToPaise(input: string | number): number | null {
  const raw = typeof input === 'number' ? String(input) : input.trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    return null;
  }
  const [wholePart, fracPart = ''] = raw.split('.');
  const whole = Number.parseInt(wholePart, 10);
  const frac = Number.parseInt((fracPart + '00').slice(0, 2), 10);
  const total = whole * 100 + frac;
  if (!Number.isSafeInteger(total) || total <= 0 || total > 1_000_000_000) {
    return null;
  }
  return total;
}

export function suggestCategory(text: string): ExpenseCategory {
  const lower = text.toLowerCase();
  if (/(swiggy|zomato|cafe|coffee|chai|restaurant|biryani|zepto|blinkit|grocery|milk|dinner|lunch)/.test(lower)) {
    return 'Food';
  }
  if (/(uber|ola|metro|irctc|flight|petrol|fuel|bus|auto|cab|indigo|rapido)/.test(lower)) {
    return 'Travel';
  }
  if (/(amazon|flipkart|myntra|ajio|store|mall|clothes|shoes|electronics)/.test(lower)) {
    return 'Shopping';
  }
  if (/(bescom|electricity|jio|airtel|wifi|broadband|gas|water|rent|recharge|bill)/.test(lower)) {
    return 'Bills';
  }
  if (/(apollo|pharma|medplus|hospital|clinic|doctor|dental|lab|health)/.test(lower)) {
    return 'Healthcare';
  }
  if (/(bookmyshow|netflix|spotify|cinema|movie|concert|prime|hotstar|game)/.test(lower)) {
    return 'Entertainment';
  }
  if (/(coursera|udemy|tuition|books|college|exam|school|course)/.test(lower)) {
    return 'Education';
  }
  return 'Other';
}

export function currentMonthKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}
