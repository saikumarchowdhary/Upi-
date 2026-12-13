import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: firebaseConfig.projectId,
    });

export const adminAuth = getAuth(adminApp);

const SESSION_SECRET = process.env['JWT_SECRET'] || crypto.randomBytes(32).toString('hex');
const WEBHOOK_SECRET = process.env['PAYMENT_WEBHOOK_SECRET'] || crypto.randomBytes(32).toString('hex');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, originalHex] = storedHash.split(':');
  if (!salt || !originalHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

interface TokenPayload {
  uid: string;
  email: string;
  role: 'user' | 'admin';
  isDemo: boolean;
  type: 'access' | 'refresh';
  exp: number;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function signToken(payload: Omit<TokenPayload, 'exp'>, ttlSeconds: number): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(
    JSON.stringify({
      ...payload,
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    })
  );
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
}

export function verifySessionToken(token: string, expectedType: 'access' | 'refresh'): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(`${header}.${body}`)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    const decoded = JSON.parse(base64UrlDecode(body)) as TokenPayload;
    if (decoded.type !== expectedType) return null;
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function signWebhookPayload(rawJson: string): string {
  return crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawJson).digest('hex');
}

export function verifyWebhookSignature(rawJson: string, signatureHex: string | undefined): boolean {
  if (!signatureHex) return false;
  const expected = signWebhookPayload(rawJson);
  const a = Buffer.from(signatureHex);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export interface AuthenticatedContext {
  uid: string;
  email: string;
  role: 'user' | 'admin';
  authProvider: 'firebase' | 'smartpay_jwt';
  isDemo: boolean;
}

export interface AuthRequest extends Request {
  auth?: AuthenticatedContext;
}

const revokedTokens = new Set<string>();

export function revokeToken(token: string): void {
  revokedTokens.add(token);
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token || revokedTokens.has(token)) {
    res.status(401).json({ error: 'Session expired or signed out. Please sign in again.' });
    return;
  }

  // Try SmartPay signed JWT first
  const localPayload = verifySessionToken(token, 'access');
  if (localPayload) {
    req.auth = {
      uid: localPayload.uid,
      email: localPayload.email,
      role: localPayload.role,
      authProvider: 'smartpay_jwt',
      isDemo: localPayload.isDemo,
    };
    next();
    return;
  }

  // Otherwise verify Firebase ID token cryptographically
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.auth = {
      uid: decoded.uid,
      email: decoded.email ?? '',
      role: 'user',
      authProvider: 'firebase',
      isDemo: false,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
};

// Sliding-window in-memory rate limiter
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function createRateLimiter(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    bucket.count += 1;
    next();
  };
}
