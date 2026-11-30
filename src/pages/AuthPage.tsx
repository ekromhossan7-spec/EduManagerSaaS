import React, { useState } from 'react';
import { Building2, GraduationCap, KeyRound, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useUiConfig } from '../context/ThemeUiContext.tsx';
import { ApiError } from '../lib/api.ts';

type AuthMode = 'login' | 'setup';

export function AuthPage() {
  const { needsSuperAdminSetup, login, setupSuperAdmin, addToast } = useAuth();
  const { themedStyleVars, t } = useUiConfig();
  const [mode, setMode] = useState<AuthMode>(needsSuperAdminSetup ? 'setup' : 'login');

  // Centralized Login state for all roles
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberSession, setRememberSession] = useState(true);

  // First-run Super Admin setup state
  const [setupFullName, setSetupFullName] = useState('Platform Administrator');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const switchMode = (next: AuthMode) => {
    setErrorMsg('');
    setMode(next);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!loginEmail.trim() || !loginPassword) {
      setErrorMsg('Please enter both your email and password.');
      return;
    }
    setSubmitting(true);
    try {
      const signedIn = await login(loginEmail.trim(), loginPassword, rememberSession);
      addToast('success', 'Signed in', `Welcome back, ${signedIn.fullName}.`);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetupSuperAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (setupFullName.trim().length < 2) {
      setErrorMsg('Full name must be at least 2 characters.');
      return;
    }
    if (setupPassword.length < 8) {
      setErrorMsg('Password must be at least 8 characters.');
      return;
    }
    if (setupPassword !== setupConfirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await setupSuperAdmin(setupFullName.trim(), setupEmail.trim(), setupPassword);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Failed to initialize Super Admin.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-ui-themed="true"
      style={themedStyleVars}
      className="min-h-screen grid lg:grid-cols-12 bg-slate-50"
    >
      {/* Left Institutional Panel */}
      <div className="lg:col-span-5 bg-slate-900 text-white p-8 sm:p-12 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-blue-700 flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5 text-white" />
            </div>
            <span className="text-lg font-bold tracking-tight">
              {t('app.brandName', 'EduManage')} SaaS
            </span>
          </div>

          <div className="mt-12 max-w-md">
            <h1 className="text-3xl font-semibold tracking-tight leading-tight text-white [text-wrap:balance]">
              Centralized portal for schools, colleges &amp; madrasas.
            </h1>
            <p className="mt-4 text-sm text-slate-300 leading-relaxed">
              Sign in with your assigned account credentials. Super Admins, Organization Admins, Teachers, Accountants, Guardians, and Students all authenticate through this single unified portal.
            </p>
          </div>
        </div>

        <div className="mt-12 pt-8 border-t border-slate-800 space-y-5 max-w-md">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-medium text-white">Centralized Provisioning</p>
              <p className="text-xs text-slate-400 mt-0.5">
                New institutions are provisioned and configured exclusively by the platform Super Admin to guarantee strict tenant governance.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Building2 className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-medium text-white">Flexible Institution Operations</p>
              <p className="text-xs text-slate-400 mt-0.5">
                Isolated workspaces with bulk CSV data tools, customizable fee workflows (manual cash, mobile banking, or bank accounts), and role-scoped audit logs.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Login Panel */}
      <div className="lg:col-span-7 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-6 sm:p-8">
          {needsSuperAdminSetup && (
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md mb-6">
              <button
                type="button"
                onClick={() => switchMode('setup')}
                className={`flex-1 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  mode === 'setup' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Platform Setup
              </button>
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`flex-1 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="mb-4 p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700">
              {errorMsg}
            </div>
          )}

          {mode === 'setup' && needsSuperAdminSetup ? (
            <form onSubmit={handleSetupSuperAdmin} className="space-y-4">
              <div>
                <div className="flex items-center gap-2 text-blue-700 mb-1">
                  <KeyRound className="w-4 h-4 shrink-0" />
                  <span className="text-xs font-semibold">First-Run Platform Claim</span>
                </div>
                <h2 className="text-xl font-semibold text-slate-900">Create Super Admin Account</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Claim the initial platform administrator account to register institutions and manage plans.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={setupFullName}
                  onChange={(e) => setSetupFullName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Admin Email</label>
                <input
                  type="email"
                  required
                  value={setupEmail}
                  onChange={(e) => setSetupEmail(e.target.value)}
                  placeholder="superadmin@edumanage.io"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={setupPassword}
                    onChange={(e) => setSetupPassword(e.target.value)}
                    placeholder="Min 8 chars"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Confirm Password</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={setupConfirmPassword}
                    onChange={(e) => setSetupConfirmPassword(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors disabled:opacity-60"
              >
                {submitting ? 'Claiming Super Admin...' : 'Initialize Super Admin'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <h2 className="text-xl font-semibold text-slate-900">
                  {t('auth.heading', 'Sign in to your account')}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {t('auth.subheading', 'Use the credentials assigned by your Super Admin or institution.')}
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('auth.emailLabel', 'Email Address')}
                </label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="name@institution.edu"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('auth.passwordLabel', 'Password')}
                </label>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberSession}
                    onChange={(e) => setRememberSession(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>{t('auth.rememberLabel', 'Remember this session for 30 days')}</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors disabled:opacity-60"
              >
                {submitting ? 'Signing in...' : t('auth.submitButton', 'Sign In')}
              </button>

              <div className="pt-3 border-t border-slate-100">
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  New organizations and user accounts are provisioned by your platform Super Admin or institution administrator.
                </p>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
