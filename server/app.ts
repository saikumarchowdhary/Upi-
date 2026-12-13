import express, { type Request, type Response } from 'express';
import crypto from 'node:crypto';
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
  type Transaction,
  type TransactionCategory,
  type TransactionStatus,
  currentMonthKey,
  rupeesToPaise,
  suggestCategory,
} from '../src/shared/types.ts';
import {
  createRateLimiter,
  hashPassword,
  requireAuth,
  revokeToken,
  signToken,
  verifyPassword,
  verifySessionToken,
  type AuthRequest,
} from './security.ts';
import { demoStore } from './demoStore.ts';
import { upiPaymentProvider, type ProviderWebhookEvent } from './paymentProvider.ts';
import {
  generateFinancialChatReply,
  generateStructuredInsights,
  type SanitizedFinancialSnapshot,
} from './gemini.ts';

export function createApp() {
  const app = express();
  app.set('trust proxy', true);

  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );

  const authLimiter = createRateLimiter(30, 60_000);
  const paymentLimiter = createRateLimiter(25, 60_000);
  const aiLimiter = createRateLimiter(20, 60_000);

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'upi-smartpay-api', mode: 'simulated_sandbox' });
  });

  // OpenAPI / Swagger spec
  app.get('/api/docs/openapi.json', (_req, res) => {
    res.json({
      openapi: '3.0.3',
      info: {
        title: 'UPI SmartPay – AI Money Manager API',
        version: '1.0.0',
        description:
          'FinTech API with simulated UPI payment workflows, idempotency, HMAC webhook verification, expense tracking, bill splitting, savings goals, and Gemini AI insights.',
      },
      paths: {
        '/api/auth/register': { post: { summary: 'Register user with dev OTP verification' } },
        '/api/auth/login': { post: { summary: 'Authenticate and receive signed access/refresh tokens' } },
        '/api/auth/logout': { post: { summary: 'Revoke current access token' } },
        '/api/auth/refresh': { post: { summary: 'Refresh access token' } },
        '/api/dashboard': { get: { summary: 'Fetch authenticated user dashboard summary' } },
        '/api/transactions': { get: { summary: 'List paginated transactions' }, post: { summary: 'Record transaction' } },
        '/api/transactions/summary': { get: { summary: 'Monthly transaction totals and breakdown' } },
        '/api/expenses': { get: { summary: 'List expenses' }, post: { summary: 'Create expense or income' } },
        '/api/expenses/{id}': { put: { summary: 'Update expense' }, delete: { summary: 'Delete expense' } },
        '/api/budgets': { get: { summary: 'List budgets' }, post: { summary: 'Create budget' } },
        '/api/budgets/{id}': { put: { summary: 'Update budget limit' } },
        '/api/ai/chat': { post: { summary: 'Ask Gemini AI about authorized financial data' } },
        '/api/ai/insights': { get: { summary: 'Generate structured AI financial insights' } },
        '/api/groups': { post: { summary: 'Create bill-splitting group' } },
        '/api/groups/{id}/expenses': { post: { summary: 'Add group expense with equal or custom split' } },
        '/api/groups/{id}/balances': { get: { summary: 'Calculate individual net balances in group' } },
        '/api/settlements': { post: { summary: 'Create or verify group settlement' } },
        '/api/savings': { get: { summary: 'List savings goals and contributions' } },
        '/api/savings/goals': { post: { summary: 'Create savings goal' } },
        '/api/savings/goals/{id}/contributions': { post: { summary: 'Record goal contribution' } },
        '/api/payments/create': { post: { summary: 'Create idempotent simulated UPI payment intent' } },
        '/api/payments/{id}/status': { get: { summary: 'Check payment status' } },
        '/api/payments/webhooks/provider': { post: { summary: 'HMAC-verified provider webhook handler' } },
      },
    });
  });

  // ---------------------------------------------------------------------------
  // MODULE 1: AUTHENTICATION (with labelled Development Mock OTP)
  // ---------------------------------------------------------------------------
  app.post('/api/auth/otp/request', authLimiter, (req, res) => {
    const { email, purpose } = req.body ?? {};
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    const otpPurpose = purpose === 'reset' ? 'reset' : 'register';
    const { devMockOtp } = demoStore.requestDevOtp(email, otpPurpose);
    res.json({
      message: 'Development mock OTP generated for testing.',
      devMockOtp,
      isMockProvider: true,
    });
  });

  app.post('/api/auth/register', authLimiter, (req, res) => {
    try {
      const { email, password, displayName, upiHandle, otpCode } = req.body ?? {};
      if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Enter a valid email address.' });
        return;
      }
      if (typeof password !== 'string' || password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }
      if (typeof displayName !== 'string' || displayName.trim().length < 2) {
        res.status(400).json({ error: 'Full name must be at least 2 characters.' });
        return;
      }
      if (typeof otpCode !== 'string' || !demoStore.verifyDevOtp(email, otpCode, 'register')) {
        res.status(400).json({ error: 'Invalid or expired development OTP code.' });
        return;
      }

      const user = demoStore.registerUser({ email, password, displayName, upiHandle });
      const accessToken = signToken(
        { uid: user.uid, email: user.email, role: user.role, isDemo: user.isDemo, type: 'access' },
        900
      );
      const refreshToken = signToken(
        { uid: user.uid, email: user.email, role: user.role, isDemo: user.isDemo, type: 'refresh' },
        7 * 86400
      );

      res.status(201).json({
        accessToken,
        refreshToken,
        profile: user.profile,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
    }
  });

  app.post('/api/auth/login', authLimiter, (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const user = demoStore.authenticate(email, password);
    if (!user) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const accessToken = signToken(
      { uid: user.uid, email: user.email, role: user.role, isDemo: user.isDemo, type: 'access' },
      900
    );
    const refreshToken = signToken(
      { uid: user.uid, email: user.email, role: user.role, isDemo: user.isDemo, type: 'refresh' },
      7 * 86400
    );

    res.json({
      accessToken,
      refreshToken,
      profile: user.profile,
    });
  });

  app.post('/api/auth/refresh', authLimiter, (req, res) => {
    const { refreshToken } = req.body ?? {};
    if (typeof refreshToken !== 'string') {
      res.status(400).json({ error: 'Refresh token is required.' });
      return;
    }
    const payload = verifySessionToken(refreshToken, 'refresh');
    if (!payload) {
      res.status(401).json({ error: 'Refresh token expired or invalid.' });
      return;
    }
    const accessToken = signToken(
      { uid: payload.uid, email: payload.email, role: payload.role, isDemo: payload.isDemo, type: 'access' },
      900
    );
    res.json({ accessToken });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthRequest, res) => {
    const header = req.headers.authorization ?? '';
    const token = header.slice('Bearer '.length).trim();
    if (token) {
      revokeToken(token);
    }
    if (req.auth) {
      demoStore.logAudit(req.auth.uid, 'USER_LOGOUT', 'session', req.auth.uid);
    }
    res.json({ message: 'Signed out successfully.' });
  });

  app.post('/api/auth/forgot-password', authLimiter, (req, res) => {
    const { email, otpCode, newPassword } = req.body ?? {};
    if (typeof email !== 'string' || typeof otpCode !== 'string' || typeof newPassword !== 'string') {
      res.status(400).json({ error: 'Email, OTP code, and new password are required.' });
      return;
    }
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }
    const ok = demoStore.resetPassword(email, otpCode, newPassword);
    if (!ok) {
      res.status(400).json({ error: 'Invalid email or expired OTP code.' });
      return;
    }
    res.json({ message: 'Password updated successfully. You can now sign in.' });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'Account profile not found on local store.' });
      return;
    }
    res.json({ profile: user.profile });
  });

  // ---------------------------------------------------------------------------
  // MODULE 2: DASHBOARD & WORKSPACE SEEDING
  // ---------------------------------------------------------------------------
  app.get('/api/dashboard', requireAuth, (req: AuthRequest, res) => {
    const summary = demoStore.getDashboardSummary(req.auth!.uid);
    if (!summary) {
      res.status(404).json({ error: 'Dashboard data not found.' });
      return;
    }
    res.json(summary);
  });

  app.post('/api/workspace/seed-demo', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.seedUserWorkspace(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ seeded: true, profile: user.profile });
  });

  // ---------------------------------------------------------------------------
  // MODULE 3 & 4: TRANSACTIONS & SIMULATED UPI PAYMENT WORKFLOWS
  // ---------------------------------------------------------------------------
  app.get('/api/transactions/summary', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const totals = {
      successfulDebitPaise: 0,
      successfulCreditPaise: 0,
      pendingCount: 0,
      failedCount: 0,
      reversedCount: 0,
      byCategory: {} as Record<string, number>,
    };
    for (const tx of user.transactions) {
      if (tx.status === 'Pending') totals.pendingCount += 1;
      if (tx.status === 'Failed') totals.failedCount += 1;
      if (tx.status === 'Reversed') totals.reversedCount += 1;
      if (tx.status === 'Successful') {
        if (tx.direction === 'debit') {
          totals.successfulDebitPaise += tx.amountPaise;
          totals.byCategory[tx.category] = (totals.byCategory[tx.category] ?? 0) + tx.amountPaise;
        } else {
          totals.successfulCreditPaise += tx.amountPaise;
        }
      }
    }
    res.json(totals);
  });

  app.get('/api/transactions', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const search = String(req.query['search'] ?? '').trim().toLowerCase();
    const category = String(req.query['category'] ?? '').trim();
    const status = String(req.query['status'] ?? '').trim();
    const from = String(req.query['from'] ?? '').trim();
    const to = String(req.query['to'] ?? '').trim();
    const page = Math.max(1, Number.parseInt(String(req.query['page'] ?? '1'), 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(String(req.query['limit'] ?? '20'), 10) || 20));

    let list = user.transactions.slice();
    if (search) {
      list = list.filter(
        (t) =>
          t.counterpartyName.toLowerCase().includes(search) ||
          t.counterpartyUpi.toLowerCase().includes(search) ||
          t.referenceId.toLowerCase().includes(search) ||
          (t.note ?? '').toLowerCase().includes(search)
      );
    }
    if (category && category !== 'All') {
      list = list.filter((t) => t.category === category);
    }
    if (status && status !== 'All') {
      list = list.filter((t) => t.status === status);
    }
    if (from) {
      list = list.filter((t) => t.txDate >= from);
    }
    if (to) {
      list = list.filter((t) => t.txDate <= to);
    }

    const total = list.length;
    const start = (page - 1) * limit;
    const items = list.slice(start, start + limit);

    res.json({ items, total, page, limit });
  });

  app.get('/api/transactions/:id', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const tx = user.transactions.find((t) => t.id === req.params['id']);
    if (!tx) {
      res.status(404).json({ error: 'Transaction not found.' });
      return;
    }
    res.json({ transaction: tx });
  });

  app.post('/api/transactions', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const body = req.body ?? {};
    const amountPaise =
      typeof body.amountPaise === 'number' ? Math.round(body.amountPaise) : rupeesToPaise(body.amountRupees ?? '');
    if (!amountPaise || amountPaise <= 0) {
      res.status(400).json({ error: 'Valid positive amount is required.' });
      return;
    }
    const tx: Transaction = {
      id: `tx_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      userId: user.uid,
      idempotencyKey: `idem_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      direction: body.direction === 'credit' ? 'credit' : 'debit',
      amountPaise,
      counterpartyName: String(body.counterpartyName || 'Manual Entry').slice(0, 120),
      counterpartyUpi: String(body.counterpartyUpi || 'manual@upismartpay').slice(0, 80),
      category: (body.category as TransactionCategory) || suggestCategory(String(body.counterpartyName || '')),
      status: 'Successful',
      note: typeof body.note === 'string' ? body.note.slice(0, 240) : undefined,
      referenceId: `UPI${Date.now().toString().slice(-8)}${crypto.randomInt(1000, 9999)}`,
      providerMode: 'simulated_sandbox',
      txDate: typeof body.txDate === 'string' && body.txDate ? body.txDate : new Date().toISOString().slice(0, 10),
    };
    user.transactions.unshift(tx);
    res.status(201).json({ transaction: tx });
  });

  // Payment creation: NEVER marks payment successful from frontend; creates Pending + triggers HMAC webhook
  app.post('/api/payments/create', requireAuth, paymentLimiter, (req: AuthRequest, res) => {
    const body = req.body ?? {};

    // Strictly refuse any PIN fields
    if ('upiPin' in body || 'pin' in body || 'mpin' in body) {
      res.status(400).json({
        error: 'UPI PINs must never be submitted to or processed by this application.',
      });
      return;
    }

    const recipientName = typeof body.recipientName === 'string' ? body.recipientName.trim() : '';
    const recipientUpi = typeof body.recipientUpi === 'string' ? body.recipientUpi.trim() : '';
    const idempotencyKey =
      typeof body.idempotencyKey === 'string' && /^[a-zA-Z0-9_-]{6,128}$/.test(body.idempotencyKey)
        ? body.idempotencyKey
        : '';

    if (!recipientName || recipientName.length > 120) {
      res.status(400).json({ error: 'Valid recipient name is required.' });
      return;
    }
    if (!/^[a-zA-Z0-9._-]+@[a-zA-Z0-9]+$/.test(recipientUpi)) {
      res.status(400).json({ error: 'Enter a valid UPI ID (e.g. merchant@okaxis).' });
      return;
    }
    if (!idempotencyKey) {
      res.status(400).json({ error: 'Valid idempotencyKey is required to prevent duplicate payments.' });
      return;
    }

    const amountPaise =
      typeof body.amountPaise === 'number' && Number.isInteger(body.amountPaise)
        ? body.amountPaise
        : rupeesToPaise(body.amountRupees ?? '');
    if (!amountPaise || amountPaise <= 0 || amountPaise > 10_000_000) {
      res.status(400).json({ error: 'Amount must be between ₹1 and ₹1,00,000.' });
      return;
    }

    const category: TransactionCategory =
      typeof body.category === 'string' &&
      ([...EXPENSE_CATEGORIES, 'Income'] as string[]).includes(body.category)
        ? (body.category as TransactionCategory)
        : suggestCategory(`${recipientName} ${body.note ?? ''}`);

    const allowedOutcomes: TransactionStatus[] = ['Successful', 'Failed', 'Pending', 'Reversed'];
    const sandboxOutcome: TransactionStatus = allowedOutcomes.includes(body.sandboxOutcome)
      ? body.sandboxOutcome
      : 'Successful';

    // Check demo wallet balance if local user
    const localUser = demoStore.getUser(req.auth!.uid);
    if (localUser && amountPaise > localUser.profile.demoWalletBalancePaise && sandboxOutcome === 'Successful') {
      res.status(400).json({ error: 'Insufficient demo wallet balance for this simulated transfer.' });
      return;
    }

    const intent = upiPaymentProvider.createPaymentIntent({
      userId: req.auth!.uid,
      idempotencyKey,
      recipientName,
      recipientUpi,
      amountPaise,
      category,
      note: typeof body.note === 'string' ? body.note.slice(0, 240) : undefined,
      sandboxOutcome,
    });

    if (localUser && !intent.deduplicated) {
      const tx: Transaction = {
        id: intent.transactionId,
        userId: localUser.uid,
        idempotencyKey,
        direction: 'debit',
        amountPaise,
        counterpartyName: recipientName,
        counterpartyUpi: recipientUpi,
        category,
        status: 'Pending',
        note: typeof body.note === 'string' ? body.note.slice(0, 240) : 'Simulated UPI Sandbox Payment',
        referenceId: intent.referenceId,
        providerMode: 'simulated_sandbox',
        txDate: new Date().toISOString().slice(0, 10),
      };
      localUser.transactions.unshift(tx);
      demoStore.logAudit(localUser.uid, 'PAYMENT_INTENT_CREATED', 'transactions', tx.id);
    }

    res.status(intent.deduplicated ? 200 : 201).json({
      transactionId: intent.transactionId,
      referenceId: intent.referenceId,
      idempotencyKey: intent.idempotencyKey,
      status: intent.status,
      providerMode: intent.providerMode,
      deduplicated: intent.deduplicated,
      webhookEvent: intent.webhookEvent,
      webhookSignature: intent.webhookSignature,
      category,
    });
  });

  app.get('/api/payments/:id/status', requireAuth, (req: AuthRequest, res) => {
    const id = String(req.params['id'] ?? '');
    const providerStatus = upiPaymentProvider.getPaymentStatus(req.auth!.uid, id);
    if (providerStatus) {
      res.json(providerStatus);
      return;
    }
    const localUser = demoStore.getUser(req.auth!.uid);
    const tx = localUser?.transactions.find((t) => t.id === id);
    if (!tx) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }
    res.json({
      userId: tx.userId,
      status: tx.status,
      referenceId: tx.referenceId,
      amountPaise: tx.amountPaise,
    });
  });

  app.post('/api/payments/webhooks/provider', (req: Request & { rawBody?: string }, res) => {
    try {
      const signature = req.header('x-smartpay-signature');
      const rawBody = req.rawBody ?? JSON.stringify(req.body ?? {});
      const { accepted, event } = upiPaymentProvider.verifyAndProcessWebhook(rawBody, signature);

      // Update local store balance & transaction atomically if user lives in local demo store
      const localUser = demoStore.getUser(event.userId);
      if (localUser) {
        const tx = localUser.transactions.find(
          (t) => t.referenceId === event.referenceId && t.idempotencyKey === event.idempotencyKey
        );
        if (tx && tx.status === 'Pending') {
          tx.status = event.status;
          if (event.status === 'Successful') {
            localUser.profile.demoWalletBalancePaise = Math.max(
              0,
              localUser.profile.demoWalletBalancePaise - tx.amountPaise
            );
            // Also record in expenses tracker automatically
            localUser.expenses.unshift({
              id: `exp_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
              userId: localUser.uid,
              type: 'expense',
              title: tx.counterpartyName,
              category: tx.category,
              amountPaise: tx.amountPaise,
              expenseDate: tx.txDate,
              notes: `UPI Ref ${tx.referenceId} (Simulated Sandbox)`,
            });
          }
          demoStore.logAudit(localUser.uid, `PAYMENT_WEBHOOK_${event.status.toUpperCase()}`, 'transactions', tx.id);
        }
      }

      res.json({ accepted, event: event as ProviderWebhookEvent });
    } catch (err) {
      res.status(401).json({ error: err instanceof Error ? err.message : 'Webhook verification failed.' });
    }
  });

  // ---------------------------------------------------------------------------
  // MODULE 5: EXPENSES & BUDGETS
  // ---------------------------------------------------------------------------
  app.get('/api/expenses', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ items: user.expenses });
  });

  app.post('/api/expenses', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const { type, title, category, amountPaise, amountRupees, expenseDate, notes } = req.body ?? {};
    if (typeof title !== 'string' || !title.trim()) {
      res.status(400).json({ error: 'Expense title is required.' });
      return;
    }
    const paise =
      typeof amountPaise === 'number' && Number.isInteger(amountPaise)
        ? amountPaise
        : rupeesToPaise(amountRupees ?? '');
    if (!paise || paise <= 0) {
      res.status(400).json({ error: 'Valid positive amount is required.' });
      return;
    }
    const entryType = type === 'income' ? 'income' : 'expense';
    const resolvedCategory: TransactionCategory =
      entryType === 'income'
        ? 'Income'
        : ([...EXPENSE_CATEGORIES] as string[]).includes(category)
          ? (category as ExpenseCategory)
          : suggestCategory(title);

    const expense: Expense = {
      id: `exp_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      userId: user.uid,
      type: entryType,
      title: title.trim().slice(0, 120),
      category: resolvedCategory,
      amountPaise: paise,
      expenseDate: typeof expenseDate === 'string' && expenseDate ? expenseDate : new Date().toISOString().slice(0, 10),
      notes: typeof notes === 'string' ? notes.slice(0, 240) : undefined,
    };
    user.expenses.unshift(expense);
    if (entryType === 'income') {
      user.profile.monthlyIncomePaise += paise;
    }
    demoStore.logAudit(user.uid, 'EXPENSE_CREATED', 'expenses', expense.id);
    res.status(201).json({ expense });
  });

  app.put('/api/expenses/:id', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const idx = user.expenses.findIndex((e) => e.id === req.params['id']);
    if (idx === -1) {
      res.status(404).json({ error: 'Expense record not found.' });
      return;
    }
    const existing = user.expenses[idx];
    const { title, category, amountPaise, amountRupees, expenseDate, notes, type } = req.body ?? {};
    const paise =
      amountPaise !== undefined || amountRupees !== undefined
        ? typeof amountPaise === 'number'
          ? Math.round(amountPaise)
          : rupeesToPaise(amountRupees ?? '')
        : existing.amountPaise;

    if (!paise || paise <= 0) {
      res.status(400).json({ error: 'Amount must be positive.' });
      return;
    }
    const updated: Expense = {
      ...existing,
      type: type === 'income' ? 'income' : type === 'expense' ? 'expense' : existing.type,
      title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 120) : existing.title,
      category: category || existing.category,
      amountPaise: paise,
      expenseDate: typeof expenseDate === 'string' && expenseDate ? expenseDate : existing.expenseDate,
      notes: typeof notes === 'string' ? notes.slice(0, 240) : existing.notes,
    };
    user.expenses[idx] = updated;
    res.json({ expense: updated });
  });

  app.delete('/api/expenses/:id', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const before = user.expenses.length;
    user.expenses = user.expenses.filter((e) => e.id !== req.params['id']);
    if (user.expenses.length === before) {
      res.status(404).json({ error: 'Expense record not found.' });
      return;
    }
    demoStore.logAudit(user.uid, 'EXPENSE_DELETED', 'expenses', String(req.params['id']));
    res.json({ deleted: true });
  });

  app.get('/api/budgets', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ items: user.budgets });
  });

  app.post('/api/budgets', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const { category, limitPaise, limitRupees, monthKey } = req.body ?? {};
    if (!([...EXPENSE_CATEGORIES] as string[]).includes(category)) {
      res.status(400).json({ error: 'Valid expense category is required.' });
      return;
    }
    const paise =
      typeof limitPaise === 'number' && Number.isInteger(limitPaise)
        ? limitPaise
        : rupeesToPaise(limitRupees ?? '');
    if (!paise || paise <= 0) {
      res.status(400).json({ error: 'Positive budget limit is required.' });
      return;
    }
    const targetMonth = typeof monthKey === 'string' && /^\d{4}-\d{2}$/.test(monthKey) ? monthKey : currentMonthKey();
    const existing = user.budgets.find((b) => b.category === category && b.monthKey === targetMonth);
    if (existing) {
      existing.limitPaise = paise;
      res.json({ budget: existing });
      return;
    }
    const budget: Budget = {
      id: `bdg_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      userId: user.uid,
      category: category as ExpenseCategory,
      limitPaise: paise,
      monthKey: targetMonth,
    };
    user.budgets.push(budget);
    res.status(201).json({ budget });
  });

  app.put('/api/budgets/:id', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const budget = user.budgets.find((b) => b.id === req.params['id']);
    if (!budget) {
      res.status(404).json({ error: 'Budget not found.' });
      return;
    }
    const paise =
      typeof req.body?.limitPaise === 'number'
        ? Math.round(req.body.limitPaise)
        : rupeesToPaise(req.body?.limitRupees ?? '');
    if (!paise || paise <= 0) {
      res.status(400).json({ error: 'Positive budget limit is required.' });
      return;
    }
    budget.limitPaise = paise;
    res.json({ budget });
  });

  // ---------------------------------------------------------------------------
  // MODULE 6: GEMINI AI FINANCIAL ASSISTANT
  // ---------------------------------------------------------------------------
  function buildSnapshotFromLocalUser(uid: string): SanitizedFinancialSnapshot | null {
    const user = demoStore.getUser(uid);
    if (!user) return null;
    const categoryTotalsPaise: Record<string, number> = {};
    let totalSpentPaise = 0;
    for (const e of user.expenses) {
      if (e.type === 'expense') {
        totalSpentPaise += e.amountPaise;
        categoryTotalsPaise[e.category] = (categoryTotalsPaise[e.category] ?? 0) + e.amountPaise;
      }
    }
    return {
      walletBalancePaise: user.profile.demoWalletBalancePaise,
      monthlyIncomePaise: user.profile.monthlyIncomePaise,
      totalSpentPaise,
      categoryTotalsPaise,
      budgets: user.budgets.map((b) => ({
        category: b.category,
        limitPaise: b.limitPaise,
        spentPaise: categoryTotalsPaise[b.category] ?? 0,
      })),
      savingsGoals: user.savingsGoals.map((g) => ({
        title: g.title,
        targetPaise: g.targetPaise,
        savedPaise: g.savedPaise,
        targetDate: g.targetDate,
      })),
      recentTransactions: user.transactions.slice(0, 15).map((t) => ({
        direction: t.direction,
        amountPaise: t.amountPaise,
        merchant: t.counterpartyName,
        category: t.category,
        status: t.status,
        date: t.txDate,
      })),
    };
  }

  app.post('/api/ai/chat', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
    try {
      const { question, snapshot } = req.body ?? {};
      if (typeof question !== 'string' || !question.trim()) {
        res.status(400).json({ error: 'Please enter a question for the AI financial assistant.' });
        return;
      }
      const userSnapshot: SanitizedFinancialSnapshot | null =
        req.auth!.authProvider === 'smartpay_jwt'
          ? buildSnapshotFromLocalUser(req.auth!.uid)
          : (snapshot as SanitizedFinancialSnapshot | undefined) ?? null;

      if (!userSnapshot) {
        res.status(400).json({ error: 'Authorized financial snapshot is required.' });
        return;
      }

      const answer = await generateFinancialChatReply(question, userSnapshot);
      res.json({ answer });
    } catch (err) {
      console.error('AI chat error:', err);
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to reach AI financial assistant right now.',
      });
    }
  });

  app.get('/api/ai/insights', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
    try {
      const snapshot = buildSnapshotFromLocalUser(req.auth!.uid);
      if (!snapshot) {
        res.status(404).json({ error: 'User financial data not found.' });
        return;
      }
      const insights = await generateStructuredInsights(snapshot);
      res.json(insights);
    } catch (err) {
      console.error('AI insights error:', err);
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to generate AI insights right now.',
      });
    }
  });

  app.post('/api/ai/insights', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
    try {
      const snapshot =
        req.auth!.authProvider === 'smartpay_jwt'
          ? buildSnapshotFromLocalUser(req.auth!.uid)
          : (req.body?.snapshot as SanitizedFinancialSnapshot | undefined) ?? null;
      if (!snapshot) {
        res.status(400).json({ error: 'Authorized financial snapshot is required.' });
        return;
      }
      const insights = await generateStructuredInsights(snapshot);
      res.json(insights);
    } catch (err) {
      console.error('AI insights error:', err);
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to generate AI insights right now.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // MODULE 7: SMART BILL SPLITTING
  // ---------------------------------------------------------------------------
  app.get('/api/friends', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ items: user.friends });
  });

  app.post('/api/friends', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const { name, upiHandle } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'Friend name is required.' });
      return;
    }
    if (typeof upiHandle !== 'string' || !/^[a-zA-Z0-9._-]+@[a-zA-Z0-9]+$/.test(upiHandle.trim())) {
      res.status(400).json({ error: 'Valid UPI handle is required.' });
      return;
    }
    const friend: Friend = {
      id: `fr_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      userId: user.uid,
      name: name.trim().slice(0, 80),
      upiHandle: upiHandle.trim().toLowerCase(),
    };
    user.friends.push(friend);
    res.status(201).json({ friend });
  });

  app.get('/api/groups', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({
      groups: user.groups,
      groupExpenses: user.groupExpenses,
      settlements: user.settlements,
    });
  });

  app.post('/api/groups', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const { name, memberNames } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'Group name is required.' });
      return;
    }
    const members = Array.isArray(memberNames)
      ? memberNames.map((m) => String(m).trim()).filter(Boolean).slice(0, 20)
      : ['You'];
    if (!members.includes('You')) members.unshift('You');

    const group: SplitGroup = {
      id: `grp_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      userId: user.uid,
      name: name.trim().slice(0, 80),
      memberNames: members,
    };
    user.groups.unshift(group);
    res.status(201).json({ group });
  });

  app.post('/api/groups/:id/expenses', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const group = user.groups.find((g) => g.id === req.params['id']);
    if (!group) {
      res.status(404).json({ error: 'Group not found.' });
      return;
    }
    const { title, paidBy, totalPaise, totalRupees, splitMode, customSharesPaise } = req.body ?? {};
    if (typeof title !== 'string' || !title.trim()) {
      res.status(400).json({ error: 'Expense title is required.' });
      return;
    }
    const paise =
      typeof totalPaise === 'number' && Number.isInteger(totalPaise)
        ? totalPaise
        : rupeesToPaise(totalRupees ?? '');
    if (!paise || paise <= 0) {
      res.status(400).json({ error: 'Positive total amount is required.' });
      return;
    }
    const mode = splitMode === 'custom' ? 'custom' : 'equal';
    if (mode === 'custom' && customSharesPaise && typeof customSharesPaise === 'object') {
      const sum = Object.values(customSharesPaise as Record<string, number>).reduce((a, b) => a + Number(b || 0), 0);
      if (sum !== paise) {
        res.status(400).json({ error: 'Custom split shares must sum exactly to the total expense amount.' });
        return;
      }
    }

    const gexp: GroupExpense = {
      id: `gexp_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      userId: user.uid,
      groupId: group.id,
      title: title.trim().slice(0, 120),
      paidBy: typeof paidBy === 'string' && paidBy.trim() ? paidBy.trim() : 'You',
      totalPaise: paise,
      splitMode: mode,
      customSharesPaise: mode === 'custom' ? customSharesPaise : undefined,
      settled: false,
    };
    user.groupExpenses.unshift(gexp);
    res.status(201).json({ groupExpense: gexp });
  });

  app.get('/api/groups/:id/balances', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const group = user.groups.find((g) => g.id === req.params['id']);
    if (!group) {
      res.status(404).json({ error: 'Group not found.' });
      return;
    }
    const balancesPaise: Record<string, number> = {};
    for (const m of group.memberNames) balancesPaise[m] = 0;

    const expenses = user.groupExpenses.filter((e) => e.groupId === group.id);
    for (const exp of expenses) {
      balancesPaise[exp.paidBy] = (balancesPaise[exp.paidBy] ?? 0) + exp.totalPaise;
      if (exp.splitMode === 'custom' && exp.customSharesPaise) {
        for (const [member, share] of Object.entries(exp.customSharesPaise)) {
          balancesPaise[member] = (balancesPaise[member] ?? 0) - share;
        }
      } else {
        const count = group.memberNames.length;
        const base = Math.floor(exp.totalPaise / count);
        let remainder = exp.totalPaise - base * count;
        for (const member of group.memberNames) {
          const share = base + (remainder > 0 ? 1 : 0);
          if (remainder > 0) remainder -= 1;
          balancesPaise[member] = (balancesPaise[member] ?? 0) - share;
        }
      }
    }

    for (const st of user.settlements.filter((s) => s.groupId === group.id && s.status === 'Verified')) {
      balancesPaise[st.fromName] = (balancesPaise[st.fromName] ?? 0) + st.amountPaise;
      balancesPaise[st.toName] = (balancesPaise[st.toName] ?? 0) - st.amountPaise;
    }

    res.json({ groupId: group.id, balancesPaise });
  });

  app.post('/api/settlements', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const { groupId, fromName, toName, amountPaise, amountRupees, verifyWithProvider } = req.body ?? {};
    const group = user.groups.find((g) => g.id === groupId);
    if (!group) {
      res.status(404).json({ error: 'Group not found.' });
      return;
    }
    const paise =
      typeof amountPaise === 'number' && Number.isInteger(amountPaise)
        ? amountPaise
        : rupeesToPaise(amountRupees ?? '');
    if (!paise || paise <= 0) {
      res.status(400).json({ error: 'Positive settlement amount is required.' });
      return;
    }
    // Settlements are only marked Verified if provider verification flag/workflow confirms
    const status: 'Pending' | 'Verified' = verifyWithProvider === true ? 'Verified' : 'Pending';
    const settlement: Settlement = {
      id: `settle_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      userId: user.uid,
      groupId: group.id,
      fromName: String(fromName || 'You').slice(0, 80),
      toName: String(toName || 'Friend').slice(0, 80),
      amountPaise: paise,
      status,
      referenceId: `STL${Date.now().toString().slice(-8)}${crypto.randomInt(1000, 9999)}`,
    };
    user.settlements.unshift(settlement);
    res.status(201).json({ settlement });
  });

  // ---------------------------------------------------------------------------
  // MODULE 8: SAVINGS GOALS
  // ---------------------------------------------------------------------------
  app.get('/api/savings', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ goals: user.savingsGoals, contributions: user.contributions });
  });

  app.post('/api/savings/goals', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const { title, targetPaise, targetRupees, targetDate } = req.body ?? {};
    if (typeof title !== 'string' || !title.trim()) {
      res.status(400).json({ error: 'Goal title is required.' });
      return;
    }
    const paise =
      typeof targetPaise === 'number' && Number.isInteger(targetPaise)
        ? targetPaise
        : rupeesToPaise(targetRupees ?? '');
    if (!paise || paise <= 0) {
      res.status(400).json({ error: 'Positive target amount is required.' });
      return;
    }
    const goal: SavingsGoal = {
      id: `goal_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      userId: user.uid,
      title: title.trim().slice(0, 100),
      targetPaise: paise,
      savedPaise: 0,
      targetDate: typeof targetDate === 'string' && targetDate ? targetDate : '2027-12-31',
    };
    user.savingsGoals.unshift(goal);
    res.status(201).json({ goal });
  });

  app.post('/api/savings/goals/:id/contributions', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const goal = user.savingsGoals.find((g) => g.id === req.params['id']);
    if (!goal) {
      res.status(404).json({ error: 'Savings goal not found.' });
      return;
    }
    const { amountPaise, amountRupees, note } = req.body ?? {};
    const paise =
      typeof amountPaise === 'number' && Number.isInteger(amountPaise)
        ? amountPaise
        : rupeesToPaise(amountRupees ?? '');
    if (!paise || paise <= 0) {
      res.status(400).json({ error: 'Positive contribution amount is required.' });
      return;
    }
    goal.savedPaise += paise;
    const contribution: SavingsContribution = {
      id: `contrib_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      userId: user.uid,
      goalId: goal.id,
      amountPaise: paise,
      note: typeof note === 'string' ? note.slice(0, 160) : 'Manual contribution',
    };
    user.contributions.unshift(contribution);
    res.status(201).json({ goal, contribution });
  });

  // ---------------------------------------------------------------------------
  // MODULE 9: PROFILE, SETTINGS & AUDIT LOGS
  // ---------------------------------------------------------------------------
  app.put('/api/profile', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const { displayName, upiHandle, notificationsEnabled, privacyShareAnalytics, monthlyIncomePaise } = req.body ?? {};
    if (typeof displayName === 'string' && displayName.trim()) {
      user.profile.displayName = displayName.trim().slice(0, 100);
    }
    if (typeof upiHandle === 'string' && /^[a-zA-Z0-9._-]+@[a-zA-Z0-9]+$/.test(upiHandle.trim())) {
      user.profile.upiHandle = upiHandle.trim().toLowerCase();
    }
    if (typeof notificationsEnabled === 'boolean') {
      user.profile.notificationsEnabled = notificationsEnabled;
    }
    if (typeof privacyShareAnalytics === 'boolean') {
      user.profile.privacyShareAnalytics = privacyShareAnalytics;
    }
    if (typeof monthlyIncomePaise === 'number' && Number.isInteger(monthlyIncomePaise) && monthlyIncomePaise >= 0) {
      user.profile.monthlyIncomePaise = monthlyIncomePaise;
    }
    demoStore.logAudit(user.uid, 'PROFILE_UPDATED', 'user_profiles', user.uid);
    res.json({ profile: user.profile });
  });

  app.post('/api/profile/change-password', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (user.isDemo) {
      res.status(400).json({ error: 'Demo account password cannot be changed in shared sandbox mode.' });
      return;
    }
    const { currentPassword, newPassword } = req.body ?? {};
    if (typeof currentPassword !== 'string' || !verifyPassword(currentPassword, user.passwordHash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }
    user.passwordHash = hashPassword(newPassword);
    demoStore.logAudit(user.uid, 'PASSWORD_CHANGED', 'users', user.uid);
    res.json({ message: 'Password updated successfully.' });
  });

  app.delete('/api/profile', requireAuth, (req: AuthRequest, res) => {
    const user = demoStore.getUser(req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    demoStore.logAudit(user.uid, 'ACCOUNT_DELETE_REQUESTED', 'users', user.uid);
    res.json({
      requested: true,
      message: user.isDemo
        ? 'Demo account deletion simulated (sandbox data preserved for demo testing).'
        : 'Account deletion request recorded.',
    });
  });

  app.get('/api/audit-logs', requireAuth, (req: AuthRequest, res) => {
    res.json({ logs: demoStore.getAuditLogs(req.auth!.uid) });
  });

  return app;
}
