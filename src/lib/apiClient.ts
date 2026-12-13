import { auth } from './firebase.ts';

// Keep SmartPay session tokens strictly in JS memory (never localStorage/sessionStorage).
let memoryAccessToken: string | null = null;
let memoryRefreshToken: string | null = null;

export function setMemoryTokens(accessToken: string | null, refreshToken: string | null) {
  memoryAccessToken = accessToken;
  memoryRefreshToken = refreshToken;
}

export function clearMemoryTokens() {
  memoryAccessToken = null;
  memoryRefreshToken = null;
}

export function hasMemorySession(): boolean {
  return Boolean(memoryAccessToken);
}

async function getBearerToken(): Promise<string | null> {
  if (memoryAccessToken) {
    return memoryAccessToken;
  }
  await auth.authStateReady();
  if (auth.currentUser) {
    return auth.currentUser.getIdToken();
  }
  return null;
}

export async function apiFetch<T = unknown>(input: string, init: RequestInit = {}): Promise<T> {
  const token = await getBearerToken();
  const headers = new Headers(init.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response = await fetch(input, { ...init, headers });

  if (response.status === 401 && memoryRefreshToken) {
    const refreshRes = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: memoryRefreshToken }),
    });
    if (refreshRes.ok) {
      const refreshed = (await refreshRes.json()) as { accessToken: string };
      memoryAccessToken = refreshed.accessToken;
      headers.set('Authorization', `Bearer ${refreshed.accessToken}`);
      response = await fetch(input, { ...init, headers });
    }
  }

  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }
  return data;
}
