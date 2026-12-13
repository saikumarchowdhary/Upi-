import React, { useState } from 'react';
import { ShieldCheck, ArrowRight, KeyRound, Mail, Lock, User as UserIcon, Sparkles } from 'lucide-react';
import { apiFetch, setMemoryTokens } from '../lib/apiClient.ts';
import { signInWithGooglePopup } from '../lib/firebase.ts';
import type { UserProfile } from '../shared/types.ts';

interface AuthScreenProps {
  onJwtSignedIn: (profile: UserProfile) => void;
}

type AuthTab = 'login' | 'register' | 'forgot';

export const AuthScreen: React.FC<AuthScreenProps> = ({ onJwtSignedIn }) => {
  const [tab, setTab] = useState<AuthTab>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [upiHandle, setUpiHandle] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [otpRequested, setOtpRequested] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const resetMessages = () => {
    setError(null);
    setInfo(null);
  };

  const handleDemoLogin = async () => {
    resetMessages();
    setLoading(true);
    try {
      const res = await apiFetch<{
        accessToken: string;
        refreshToken: string;
        profile: UserProfile;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: 'demo@upismartpay.com',
          password: 'Demo@12345',
        }),
      });
      setMemoryTokens(res.accessToken, res.refreshToken);
      onJwtSignedIn(res.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    resetMessages();
    setLoading(true);
    try {
      await signInWithGooglePopup();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestOtp = async (purpose: 'register' | 'reset') => {
    resetMessages();
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address first.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ devMockOtp: string; message: string }>('/api/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), purpose }),
      });
      setOtpRequested(true);
      setDevOtpHint(res.devMockOtp);
      setInfo('Development Mock OTP generated below for verification.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to request development OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setLoading(true);

    try {
      if (tab === 'login') {
        const res = await apiFetch<{
          accessToken: string;
          refreshToken: string;
          profile: UserProfile;
        }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: email.trim(), password }),
        });
        setMemoryTokens(res.accessToken, res.refreshToken);
        onJwtSignedIn(res.profile);
      } else if (tab === 'register') {
        const res = await apiFetch<{
          accessToken: string;
          refreshToken: string;
          profile: UserProfile;
        }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            email: email.trim(),
            password,
            displayName: displayName.trim(),
            upiHandle: upiHandle.trim() || undefined,
            otpCode: otpCode.trim(),
          }),
        });
        setMemoryTokens(res.accessToken, res.refreshToken);
        onJwtSignedIn(res.profile);
      } else {
        const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({
            email: email.trim(),
            otpCode: otpCode.trim(),
            newPassword: password,
          }),
        });
        setInfo(res.message);
        setTab('login');
        setPassword('');
        setOtpCode('');
        setDevOtpHint(null);
        setOtpRequested(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Brand / FinTech Overview Column */}
      <div className="lg:w-[46%] bg-[#0B1533] text-white p-8 lg:p-14 flex flex-col justify-between">
        <div>
          <div className="text-xl font-bold tracking-tight text-white">UPI SmartPay</div>
          <h1 className="text-3xl lg:text-4xl font-semibold tracking-tight mt-10 leading-tight text-balance">
            Intelligent UPI payments and everyday money clarity.
          </h1>
          <p className="text-slate-300 mt-4 text-sm lg:text-base leading-relaxed max-w-md">
            Track expenses automatically, manage monthly category budgets, split bills with friends, and query your spending patterns with Gemini AI.
          </p>

          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-lg">
            <div className="border border-white/10 bg-white/5 rounded-xl p-4">
              <div className="text-xs text-slate-400">Payment Sandbox</div>
              <div className="text-sm font-medium text-white mt-1">Idempotent UPI & QR simulation</div>
            </div>
            <div className="border border-white/10 bg-white/5 rounded-xl p-4">
              <div className="text-xs text-slate-400">Money Clarity</div>
              <div className="text-sm font-medium text-white mt-1">Budgets, splits & savings goals</div>
            </div>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-white/10 text-xs text-slate-400 leading-relaxed max-w-md">
          Simulated FinTech sandbox. Demo wallets use synthetic INR balances and never process real bank debits or collect UPI PINs.
        </div>
      </div>

      {/* Right Authentication Form */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
          <div className="flex items-center justify-between gap-4 mb-6">
            <div>
              <h2 className="text-xl font-semibold text-slate-900">
                {tab === 'login' ? 'Sign in to SmartPay' : tab === 'register' ? 'Create SmartPay Account' : 'Reset Password'}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Access your wallet, expenses, and AI money insights
              </p>
            </div>
            <ShieldCheck className="w-6 h-6 text-indigo-700 shrink-0" />
          </div>

          {/* Instant Demo & Google Sign-In */}
          <div className="space-y-3 mb-6">
            <button
              type="button"
              disabled={loading}
              onClick={handleDemoLogin}
              className="w-full h-11 px-4 rounded-xl bg-[#0B1533] text-white text-sm font-medium hover:bg-[#13224d] transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" />
              <span>Try Demo Account (demo@upismartpay.com)</span>
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleLogin}
              className="w-full h-11 px-4 rounded-xl bg-white border border-slate-300 text-slate-800 text-sm font-medium hover:bg-slate-50 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <span>Continue with Google (Cloud Sync)</span>
              <ArrowRight className="w-4 h-4 text-slate-500" />
            </button>
          </div>

          <div className="relative flex py-2 items-center mb-5">
            <div className="flex-grow border-t border-slate-200" />
            <span className="shrink mx-3 text-xs text-slate-400">or use email & password</span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          {/* Segmented Mode Tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl mb-5">
            {(['login', 'register', 'forgot'] as AuthTab[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setTab(mode);
                  resetMessages();
                  setOtpRequested(false);
                  setDevOtpHint(null);
                }}
                className={`py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  tab === mode ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mode === 'login' ? 'Sign In' : mode === 'register' ? 'Register' : 'Reset'}
              </button>
            ))}
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700" role="alert">
              {error}
            </div>
          )}

          {info && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
              {info}
            </div>
          )}

          {devOtpHint && (
            <div className="mb-4 p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900">
              <span className="font-semibold">Development Mock OTP:</span>{' '}
              <span className="font-mono font-semibold">{devOtpHint}</span> (for local verification only)
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {tab === 'register' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Ananya Verma"
                    className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="demo@upismartpay.com"
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>
            </div>

            {tab === 'register' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Preferred UPI Handle <span className="text-slate-400">(optional)</span>
                </label>
                <input
                  type="text"
                  value={upiHandle}
                  onChange={(e) => setUpiHandle(e.target.value)}
                  placeholder="ananya@upismartpay"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>
            )}

            {(tab === 'register' || tab === 'forgot') && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-700">OTP Verification (Dev Mock)</label>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleRequestOtp(tab === 'register' ? 'register' : 'reset')}
                    className="text-xs font-medium text-indigo-700 hover:underline"
                  >
                    {otpRequested ? 'Regenerate Mock OTP' : 'Generate Mock OTP'}
                  </button>
                </div>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="6-digit mock OTP"
                    className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {tab === 'forgot' ? 'New Password (min 8 chars)' : 'Password'}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="password"
                  required
                  minLength={tab === 'login' ? 1 : 8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={tab === 'login' ? 'Demo@12345' : 'At least 8 characters'}
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-xl bg-indigo-700 text-white text-sm font-medium hover:bg-indigo-800 transition-colors disabled:opacity-60"
            >
              {loading
                ? 'Please wait...'
                : tab === 'login'
                  ? 'Sign In'
                  : tab === 'register'
                    ? 'Verify OTP & Create Account'
                    : 'Reset Password'}
            </button>
          </form>

          <p className="text-[11px] text-slate-500 mt-4 text-center">
            Demo Credentials: <span className="font-mono text-slate-700">demo@upismartpay.com</span> /{' '}
            <span className="font-mono text-slate-700">Demo@12345</span>
          </p>
        </div>
      </div>
    </div>
  );
};
