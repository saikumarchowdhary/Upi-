import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server/app.ts';
import { formatINR, rupeesToPaise, suggestCategory } from '../src/shared/types.ts';

let server: http.Server;
let baseUrl = '';

before(async () => {
  const app = createApp();
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

async function jsonReq<T = Record<string, unknown>>(
  path: string,
  options: { method?: string; body?: unknown; token?: string; headers?: Record<string, string> } = {}
) {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

describe('Monetary & Category Helpers', () => {
  it('converts rupee strings to integer paise safely without floating-point errors', () => {
    assert.equal(rupeesToPaise('19.99'), 1999);
    assert.equal(rupeesToPaise('450'), 45000);
    assert.equal(rupeesToPaise('-10'), null);
    assert.equal(rupeesToPaise('abc'), null);
    assert.match(formatINR(4285000), /42,850/);
  });

  it('auto-suggests realistic expense categories from merchant text', () => {
    assert.equal(suggestCategory('Swiggy Instamart'), 'Food');
    assert.equal(suggestCategory('Namma Metro Recharge'), 'Travel');
    assert.equal(suggestCategory('BESCOM Electricity'), 'Bills');
    assert.equal(suggestCategory('Apollo Pharmacy'), 'Healthcare');
  });
});

describe('Authentication, Authorization & Registration', () => {
  it('blocks unauthenticated access to protected endpoints', async () => {
    const res = await jsonReq('/api/dashboard');
    assert.equal(res.status, 401);
  });

  it('logs in demo account and fetches 20 seeded transactions', async () => {
    const login = await jsonReq<{ accessToken: string; profile: { email: string } }>('/api/auth/login', {
      method: 'POST',
      body: { email: 'demo@upismartpay.com', password: 'Demo@12345' },
    });
    assert.equal(login.status, 200);
    assert.equal(login.data.profile.email, 'demo@upismartpay.com');

    const txRes = await jsonReq<{ items: unknown[]; total: number }>('/api/transactions?limit=50', {
      token: login.data.accessToken,
    });
    assert.equal(txRes.status, 200);
    assert.equal(txRes.data.total, 20);
  });

  it('registers a user via dev mock OTP, refreshes token, and revokes on logout', async () => {
    const email = `test_${Date.now()}@upismartpay.com`;
    const otpRes = await jsonReq<{ devMockOtp: string }>('/api/auth/otp/request', {
      method: 'POST',
      body: { email, purpose: 'register' },
    });
    assert.equal(otpRes.status, 200);

    const reg = await jsonReq<{ accessToken: string; refreshToken: string }>('/api/auth/register', {
      method: 'POST',
      body: {
        email,
        password: 'TestPassword@123',
        displayName: 'Test Engineer',
        otpCode: otpRes.data.devMockOtp,
      },
    });
    assert.equal(reg.status, 201);

    const refreshed = await jsonReq<{ accessToken: string }>('/api/auth/refresh', {
      method: 'POST',
      body: { refreshToken: reg.data.refreshToken },
    });
    assert.equal(refreshed.status, 200);

    const logout = await jsonReq('/api/auth/logout', {
      method: 'POST',
      token: refreshed.data.accessToken,
    });
    assert.equal(logout.status, 200);

    const afterLogout = await jsonReq('/api/dashboard', {
      token: refreshed.data.accessToken,
    });
    assert.equal(afterLogout.status, 401);
  });
});

describe('Simulated UPI Payments, Idempotency & Webhook Security', () => {
  it('rejects requests containing UPI PIN fields', async () => {
    const login = await jsonReq<{ accessToken: string }>('/api/auth/login', {
      method: 'POST',
      body: { email: 'demo@upismartpay.com', password: 'Demo@12345' },
    });

    const badPay = await jsonReq('/api/payments/create', {
      method: 'POST',
      token: login.data.accessToken,
      body: {
        recipientName: 'Coffee Shop',
        recipientUpi: 'coffee@ybl',
        amountPaise: 15000,
        idempotencyKey: 'idem_pin_test_1',
        upiPin: '1234',
      },
    });
    assert.equal(badPay.status, 400);
  });

  it('rejects forged webhook signatures', async () => {
    const res = await jsonReq('/api/payments/webhooks/provider', {
      method: 'POST',
      headers: { 'x-smartpay-signature': 'deadbeef0000' },
      body: { eventId: 'evt_fake', referenceId: 'UPI1234', status: 'Successful' },
    });
    assert.equal(res.status, 401);
  });

  it('enforces idempotency and verifies Successful, Failed, Pending, and Reversed flows', async () => {
    const login = await jsonReq<{ accessToken: string; profile: { demoWalletBalancePaise: number } }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: { email: 'demo@upismartpay.com', password: 'Demo@12345' },
      }
    );
    const token = login.data.accessToken;
    const initialBalance = login.data.profile.demoWalletBalancePaise;

    const idemKey = `idem_test_${Date.now()}`;
    const intent1 = await jsonReq<{
      transactionId: string;
      status: string;
      deduplicated: boolean;
      webhookEvent: unknown;
      webhookSignature: string;
    }>('/api/payments/create', {
      method: 'POST',
      token,
      body: {
        recipientName: 'Swiggy Test',
        recipientUpi: 'swiggy@icici',
        amountPaise: 25000,
        idempotencyKey: idemKey,
        sandboxOutcome: 'Successful',
      },
    });
    assert.equal(intent1.status, 201);
    assert.equal(intent1.data.status, 'Pending');
    assert.equal(intent1.data.deduplicated, false);

    // Duplicate call with same idempotencyKey must deduplicate
    const intentDup = await jsonReq<{ transactionId: string; deduplicated: boolean }>('/api/payments/create', {
      method: 'POST',
      token,
      body: {
        recipientName: 'Swiggy Test',
        recipientUpi: 'swiggy@icici',
        amountPaise: 25000,
        idempotencyKey: idemKey,
      },
    });
    assert.equal(intentDup.status, 200);
    assert.equal(intentDup.data.deduplicated, true);
    assert.equal(intentDup.data.transactionId, intent1.data.transactionId);

    // Verify webhook finalizes Successful & deducts exactly 25000 paise once
    const webhookRes = await jsonReq('/api/payments/webhooks/provider', {
      method: 'POST',
      headers: { 'x-smartpay-signature': intent1.data.webhookSignature },
      body: intent1.data.webhookEvent,
    });
    assert.equal(webhookRes.status, 200);

    const dashAfter = await jsonReq<{ profile: { demoWalletBalancePaise: number } }>('/api/dashboard', { token });
    assert.equal(dashAfter.data.profile.demoWalletBalancePaise, initialBalance - 25000);

    // Test Failed, Pending, and Reversed statuses
    for (const outcome of ['Failed', 'Pending', 'Reversed'] as const) {
      const k = `idem_${outcome}_${Date.now()}`;
      const intent = await jsonReq<{
        transactionId: string;
        webhookEvent: unknown;
        webhookSignature: string;
      }>('/api/payments/create', {
        method: 'POST',
        token,
        body: {
          recipientName: `Test ${outcome}`,
          recipientUpi: 'test@ybl',
          amountPaise: 10000,
          idempotencyKey: k,
          sandboxOutcome: outcome,
        },
      });
      await jsonReq('/api/payments/webhooks/provider', {
        method: 'POST',
        headers: { 'x-smartpay-signature': intent.data.webhookSignature },
        body: intent.data.webhookEvent,
      });
      const statusCheck = await jsonReq<{ status: string }>(`/api/payments/${intent.data.transactionId}/status`, {
        token,
      });
      assert.equal(statusCheck.data.status, outcome);
    }
  });
});

describe('Expenses, Bill Splitting, Savings & AI Input Validation', () => {
  it('creates, updates, and deletes an expense and validates custom bill split sum', async () => {
    const login = await jsonReq<{ accessToken: string }>('/api/auth/login', {
      method: 'POST',
      body: { email: 'demo@upismartpay.com', password: 'Demo@12345' },
    });
    const token = login.data.accessToken;

    const createdExp = await jsonReq<{ expense: { id: string } }>('/api/expenses', {
      method: 'POST',
      token,
      body: { type: 'expense', title: 'Metro Pass', amountPaise: 50000 },
    });
    assert.equal(createdExp.status, 201);

    const updatedExp = await jsonReq<{ expense: { amountPaise: number } }>(
      `/api/expenses/${createdExp.data.expense.id}`,
      {
        method: 'PUT',
        token,
        body: { amountPaise: 60000 },
      }
    );
    assert.equal(updatedExp.status, 200);
    assert.equal(updatedExp.data.expense.amountPaise, 60000);

    const delExp = await jsonReq(`/api/expenses/${createdExp.data.expense.id}`, {
      method: 'DELETE',
      token,
    });
    assert.equal(delExp.status, 200);

    // Custom bill split mismatch must fail
    const badSplit = await jsonReq('/api/groups/grp_demo_01/expenses', {
      method: 'POST',
      token,
      body: {
        title: 'Mismatch Dinner',
        paidBy: 'You',
        totalPaise: 10000,
        splitMode: 'custom',
        customSharesPaise: { You: 2000, 'Priya Nair': 2000, 'Rohan Verma': 2000 },
      },
    });
    assert.equal(badSplit.status, 400);

    // Empty AI prompt must fail validation
    const badAi = await jsonReq('/api/ai/chat', {
      method: 'POST',
      token,
      body: { question: '   ' },
    });
    assert.equal(badAi.status, 400);
  });
});
