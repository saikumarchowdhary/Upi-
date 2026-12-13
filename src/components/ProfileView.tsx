import React, { useState } from 'react';
import { Bell, Lock, LogOut, Shield, Trash2, UserCheck } from 'lucide-react';
import { type UserProfile, rupeesToPaise } from '../shared/types.ts';
import { DEMO_AVATARS } from '../shared/seedData.ts';

interface ProfileViewProps {
  profile: UserProfile;
  authMode: 'firebase' | 'jwt';
  onUpdateProfile: (updates: {
    displayName: string;
    upiHandle: string;
    notificationsEnabled: boolean;
    privacyShareAnalytics: boolean;
    monthlyIncomePaise: number;
  }) => Promise<void>;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  onRequestDeleteAccount: () => Promise<string>;
  onLoadDemoDataset: () => Promise<void>;
  onLogout: () => Promise<void>;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  authMode,
  onUpdateProfile,
  onChangePassword,
  onRequestDeleteAccount,
  onLoadDemoDataset,
  onLogout,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [upiHandle, setUpiHandle] = useState(profile.upiHandle);
  const [monthlyIncome, setMonthlyIncome] = useState(String(profile.monthlyIncomePaise / 100));
  const [notificationsEnabled, setNotificationsEnabled] = useState(profile.notificationsEnabled);
  const [privacyShareAnalytics, setPrivacyShareAnalytics] = useState(profile.privacyShareAnalytics);

  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    const incomePaise = monthlyIncome.trim() === '0' ? 0 : rupeesToPaise(monthlyIncome);
    if (incomePaise === null) {
      setError('Enter a valid non-negative monthly income.');
      return;
    }
    if (!/^[a-zA-Z0-9._-]+@[a-zA-Z0-9]+$/.test(upiHandle.trim())) {
      setError('Enter a valid UPI handle (e.g. name@upismartpay).');
      return;
    }
    setBusy(true);
    try {
      await onUpdateProfile({
        displayName: displayName.trim(),
        upiHandle: upiHandle.trim().toLowerCase(),
        notificationsEnabled,
        privacyShareAnalytics,
        monthlyIncomePaise: incomePaise,
      });
      setMessage('Profile & preferences saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    setBusy(true);
    try {
      await onChangePassword(currentPw, newPw);
      setCurrentPw('');
      setNewPw('');
      setMessage('Password updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Profile & Settings</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Personal details, security controls, notifications, and privacy settings
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 self-start"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>

      {message && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {message}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700" role="alert">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Profile Card */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
          <div className="flex items-center gap-4 pb-5 border-b border-slate-100">
            <img
              src={profile.avatarUrl || DEMO_AVATARS.primary}
              alt={profile.displayName}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-2xl object-cover border border-slate-200 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-lg font-semibold text-slate-900 truncate">{profile.displayName}</div>
              <div className="text-xs text-slate-500 truncate">{profile.email}</div>
              <div className="text-xs font-mono text-indigo-700 mt-0.5 truncate">{profile.upiHandle}</div>
            </div>
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">UPI Handle</label>
                <input
                  type="text"
                  required
                  value={upiHandle}
                  onChange={(e) => setUpiHandle(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Monthly Income Target (₹)</label>
              <input
                type="text"
                inputMode="decimal"
                value={monthlyIncome}
                onChange={(e) => setMonthlyIncome(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono tabular-nums"
              />
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-100">
              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <div className="flex items-center gap-2.5">
                  <Bell className="w-4 h-4 text-slate-500" />
                  <div>
                    <div className="text-xs font-medium text-slate-900">Payment & Budget Notifications</div>
                    <div className="text-[11px] text-slate-500">Alerts when spending crosses 80% of budget cap</div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={notificationsEnabled}
                  onChange={(e) => setNotificationsEnabled(e.target.checked)}
                  className="h-4 w-4 accent-indigo-700"
                />
              </label>

              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <div className="flex items-center gap-2.5">
                  <Shield className="w-4 h-4 text-slate-500" />
                  <div>
                    <div className="text-xs font-medium text-slate-900">AI Insights Personalization</div>
                    <div className="text-[11px] text-slate-500">Allow sanitized category totals to power AI assistant</div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={privacyShareAnalytics}
                  onChange={(e) => setPrivacyShareAnalytics(e.target.checked)}
                  className="h-4 w-4 accent-indigo-700"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="px-5 h-10 rounded-xl bg-indigo-700 text-white text-xs font-medium hover:bg-indigo-800 disabled:opacity-60"
            >
              {busy ? 'Saving...' : 'Save Profile Settings'}
            </button>
          </form>
        </div>

        {/* Security & Account Actions */}
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
              <Lock className="w-4 h-4 text-indigo-700" />
              <span>Security & Password</span>
            </div>

            {authMode === 'firebase' ? (
              <div className="text-xs text-slate-600 leading-relaxed flex items-start gap-2">
                <UserCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>Your account is secured via Google Sign-In and Firebase ID token verification.</span>
              </div>
            ) : profile.isDemo ? (
              <p className="text-xs text-slate-600 leading-relaxed">
                Demo account credentials are fixed for sandbox evaluation (<span className="font-mono">demo@upismartpay.com</span>).
              </p>
            ) : (
              <form onSubmit={handlePasswordSubmit} className="space-y-3">
                <input
                  type="password"
                  required
                  value={currentPw}
                  onChange={(e) => setCurrentPw(e.target.value)}
                  placeholder="Current password"
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  placeholder="New password (min 8 chars)"
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full h-9 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
                >
                  Change Password
                </button>
              </form>
            )}
          </div>

          {!profile.seededDemoData && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Sample FinTech Dataset</h3>
              <p className="text-xs text-slate-600">
                Load 20 synthetic UPI transactions, 10 expenses, 3 budgets, 2 savings goals, and 2 bill-split groups.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={onLoadDemoDataset}
                className="w-full h-9 rounded-xl bg-indigo-700 text-white text-xs font-medium hover:bg-indigo-800"
              >
                Load Sample Data
              </button>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
            <div className="flex items-center gap-2 text-red-700 font-semibold text-sm">
              <Trash2 className="w-4 h-4" />
              <span>Account Deletion</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Submit a request to permanently delete your simulated SmartPay profile and transaction records.
            </p>
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="w-full h-9 rounded-xl border border-red-200 text-red-700 text-xs font-medium hover:bg-red-50"
            >
              Request Account Deletion
            </button>
          </div>
        </div>
      </div>

      {confirmDeleteOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-sm w-full p-6 shadow-xl space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Confirm Account Deletion Request</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              This will record an account deletion request for <span className="font-mono">{profile.email}</span>.
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                className="flex-1 h-10 rounded-xl border border-slate-200 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const msg = await onRequestDeleteAccount();
                    setMessage(msg);
                    setConfirmDeleteOpen(false);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Request failed.');
                    setConfirmDeleteOpen(false);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="flex-1 h-10 rounded-xl bg-red-600 text-white text-xs font-medium hover:bg-red-700"
              >
                Confirm Request
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
