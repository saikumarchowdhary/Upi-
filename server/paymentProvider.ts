import crypto from 'node:crypto';
import type { TransactionCategory, TransactionStatus } from '../src/shared/types.ts';
import { signWebhookPayload, verifyWebhookSignature } from './security.ts';

export interface PaymentIntentInput {
  userId: string;
  idempotencyKey: string;
  recipientName: string;
  recipientUpi: string;
  amountPaise: number;
  category: TransactionCategory;
  note?: string;
  sandboxOutcome?: TransactionStatus;
}

export interface ProviderWebhookEvent {
  eventId: string;
  userId: string;
  referenceId: string;
  idempotencyKey: string;
  status: TransactionStatus;
  amountPaise: number;
  timestamp: string;
}

export interface PaymentIntentResult {
  transactionId: string;
  referenceId: string;
  idempotencyKey: string;
  status: TransactionStatus;
  providerMode: 'simulated_sandbox';
  deduplicated: boolean;
  webhookEvent?: ProviderWebhookEvent;
  webhookSignature?: string;
}

export class SimulatedUpiSandboxProvider {
  private readonly idempotencyCache = new Map<string, PaymentIntentResult>();
  private readonly webhookEvents = new Map<string, ProviderWebhookEvent>();
  private readonly statusByTxId = new Map<string, { userId: string; status: TransactionStatus; referenceId: string; amountPaise: number }>();

  createPaymentIntent(input: PaymentIntentInput): PaymentIntentResult {
    const cacheKey = `${input.userId}:${input.idempotencyKey}`;
    const existing = this.idempotencyCache.get(cacheKey);
    if (existing) {
      return { ...existing, deduplicated: true };
    }

    const transactionId = `tx_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const referenceId = `UPI${Date.now().toString().slice(-8)}${crypto.randomInt(1000, 9999)}`;
    const targetOutcome: TransactionStatus = input.sandboxOutcome ?? 'Successful';

    // Always start as Pending before trusted server-side webhook verification
    const initialStatus: TransactionStatus = 'Pending';

    const webhookEvent: ProviderWebhookEvent = {
      eventId: `evt_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      userId: input.userId,
      referenceId,
      idempotencyKey: input.idempotencyKey,
      status: targetOutcome,
      amountPaise: input.amountPaise,
      timestamp: new Date().toISOString(),
    };

    const rawBody = JSON.stringify(webhookEvent);
    const webhookSignature = signWebhookPayload(rawBody);

    const result: PaymentIntentResult = {
      transactionId,
      referenceId,
      idempotencyKey: input.idempotencyKey,
      status: initialStatus,
      providerMode: 'simulated_sandbox',
      deduplicated: false,
      webhookEvent,
      webhookSignature,
    };

    this.idempotencyCache.set(cacheKey, result);
    this.statusByTxId.set(transactionId, {
      userId: input.userId,
      status: initialStatus,
      referenceId,
      amountPaise: input.amountPaise,
    });

    return result;
  }

  verifyAndProcessWebhook(rawBody: string, signatureHex: string | undefined): {
    accepted: boolean;
    event: ProviderWebhookEvent;
  } {
    if (!verifyWebhookSignature(rawBody, signatureHex)) {
      throw new Error('Invalid payment provider webhook signature.');
    }
    const event = JSON.parse(rawBody) as ProviderWebhookEvent;
    if (this.webhookEvents.has(event.eventId)) {
      return { accepted: true, event };
    }
    this.webhookEvents.set(event.eventId, event);

    for (const [txId, record] of this.statusByTxId.entries()) {
      if (record.referenceId === event.referenceId && record.userId === event.userId) {
        this.statusByTxId.set(txId, { ...record, status: event.status });
      }
    }

    return { accepted: true, event };
  }

  getPaymentStatus(userId: string, transactionId: string) {
    const rec = this.statusByTxId.get(transactionId);
    if (!rec || rec.userId !== userId) {
      return null;
    }
    return rec;
  }
}

export const upiPaymentProvider = new SimulatedUpiSandboxProvider();
