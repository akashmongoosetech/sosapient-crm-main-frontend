import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, ShieldAlert, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../api/client';
import { BrandLogo } from '../components/ui/BrandLogo';

type TokenState = 'checking' | 'valid' | 'invalid' | 'missing';

export function ResetPasswordPage({
  onNavigate,
}: {
  onNavigate?: (path: string) => void;
} = {}) {
  const [token] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('token') || '';
  });
  const [tokenState, setTokenState] = useState<TokenState>(token ? 'checking' : 'missing');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) return;
    let active = true;
    (async () => {
      try {
        await apiFetch<{ valid: boolean }>(
          '/auth/validate-reset-token',
          { method: 'POST', body: JSON.stringify({ token }) },
          false
        );
        if (active) setTokenState('valid');
      } catch {
        if (active) setTokenState('invalid');
      }
    })();
    return () => {
      active = false;
    };
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ message: string }>(
        '/auth/reset-password',
        {
          method: 'POST',
          body: JSON.stringify({ token, newPassword, confirmPassword }),
        },
        false
      );
      toast.success(res.message || 'Password reset. Please sign in with your new password.');
      onNavigate?.('/login');
    } catch (err: any) {
      setError(err?.message || 'Unable to reset password.');
      if (String(err?.message || '').toLowerCase().includes('expired')) {
        setTokenState('invalid');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] flex flex-col">
      <header className="flex items-center gap-3 px-4 sm:px-6 lg:px-10 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
        <BrandLogo size="md" />
        <span className="text-sm text-slate-500 dark:text-slate-400">Sosapient CRM</span>
      </header>

      <main className="flex-1 w-full mx-auto px-6 py-10 lg:py-14 max-w-xl flex flex-col justify-center">
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-7 lg:p-9">
          <div className="flex items-center gap-2.5 mb-2">
            <KeyRound className="h-5 w-5 text-[#635BDB]" aria-hidden="true" />
            <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100">
              Set a new password
            </h1>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Choose a new password for your SoSapient CRM account. You will be signed out of all
            devices and must sign in again with the new password.
          </p>

          {tokenState === 'checking' && (
            <p className="mt-6 text-sm text-slate-500 dark:text-slate-400">
              Verifying your reset link…
            </p>
          )}

          {(tokenState === 'missing' || tokenState === 'invalid') && (
            <div className="mt-6 space-y-4">
              <div className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300 flex gap-2.5">
                <ShieldAlert className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
                <span>
                  This password reset link is invalid or has expired. Request a new reset link
                  from the sign-in page.
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate?.('/login')}
                className="px-5 py-2.5 rounded-lg bg-[#635BDB] hover:bg-[#5249C9] text-white text-sm font-medium transition-colors"
              >
                Back to Sign In
              </button>
            </div>
          )}

          {tokenState === 'valid' && (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="reset-new-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  New Password (min 8 chars)
                </label>
                <div className="relative">
                  <input
                    id="reset-new-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#635BDB]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="reset-confirm-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Confirm New Password
                </label>
                <input
                  id="reset-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#635BDB]"
                />
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-lg bg-[#635BDB] hover:bg-[#5249C9] disabled:opacity-60 text-white text-sm font-semibold transition-colors"
              >
                {submitting ? 'Resetting password…' : 'Reset Password'}
              </button>
            </form>
          )}

          <div className="mt-8 pt-5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="h-4 w-4 text-[#635BDB] shrink-0" aria-hidden="true" />
            <span>Reset links are single-use and expire quickly. Never share them.</span>
          </div>
        </section>
      </main>
    </div>
  );
}
