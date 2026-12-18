'use client';

import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  GitBranch,
  FileCode2,
  MonitorPlay,
  Database,
  RefreshCw,
  Asterisk,
  ArrowLeft,
  CheckCircle2,
  Mail,
  ShieldCheck,
  KeyRound,
} from 'lucide-react';
import type { AuthUser } from '@/lib/types';
import ThemeToggle from './ThemeToggle';

interface AuthScreenProps {
  databaseConfigured: boolean;
  databaseError?: string | null;
  onAuthenticated: (token: string, user: AuthUser) => void;
  onRetryConnection: () => Promise<void>;
}

type AuthMode = 'login' | 'signup' | 'forgot';
type ForgotStep = 'email' | 'otp' | 'password';

export default function AuthScreen({
  databaseConfigured,
  databaseError,
  onAuthenticated,
  onRetryConnection,
}: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checkingDb, setCheckingDb] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // Forgot password flow state (kept strictly in React memory)
  const [forgotStep, setForgotStep] = useState<ForgotStep>('email');
  const [resetEmail, setResetEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [forgotInfo, setForgotInfo] = useState<string | null>(null);
  const [resendingOtp, setResendingOtp] = useState(false);

  const handleRetryDb = async () => {
    setCheckingDb(true);
    setError(null);
    try {
      await onRetryConnection();
    } finally {
      setCheckingDb(false);
    }
  };

  const enterForgotFlow = () => {
    setMode('forgot');
    setForgotStep('email');
    setResetEmail(email.trim());
    setOtpCode('');
    setResetToken(null);
    setNewPassword('');
    setConfirmPassword('');
    setShowNewPassword(false);
    setError(null);
    setSuccessNotice(null);
    setForgotInfo(null);
  };

  const exitForgotFlow = (nextMode: 'login' | 'signup' = 'login', notice?: string) => {
    setMode(nextMode);
    setForgotStep('email');
    setOtpCode('');
    setResetToken(null);
    setNewPassword('');
    setConfirmPassword('');
    setForgotInfo(null);
    setError(null);
    setSuccessNotice(notice || null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessNotice(null);
    setLoading(true);

    try {
      const endpoint = mode === 'signup' ? '/api/auth/signup' : '/api/auth/login';
      const payload =
        mode === 'signup' ? { name, email, password } : { email, password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as {
        token?: string;
        user?: AuthUser;
        error?: string;
      };

      if (!res.ok || !data.token || !data.user) {
        setError(data.error || 'Authentication failed. Please check your details.');
        return;
      }

      onAuthenticated(data.token, data.user);
    } catch {
      setError('Unable to reach authentication server.');
    } finally {
      setLoading(false);
    }
  };

  const requestResetOtp = async (targetEmail: string, isResend = false) => {
    const normalized = targetEmail.trim().toLowerCase();
    if (!normalized) {
      setError('Please enter your email address.');
      return;
    }

    setError(null);
    if (isResend) {
      setResendingOtp(true);
    } else {
      setLoading(true);
    }

    try {
      const res = await fetch('/api/auth/forgot-password/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalized }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        setError(data.error || 'Unable to send verification code.');
        return;
      }

      setResetEmail(normalized);
      setOtpCode('');
      setResetToken(null);
      setForgotStep('otp');
      setForgotInfo(
        isResend
          ? 'A new verification code has been issued.'
          : data.message || 'Verification code issued.'
      );
    } catch {
      setError('Unable to reach password reset server.');
    } finally {
      if (isResend) {
        setResendingOtp(false);
      } else {
        setLoading(false);
      }
    }
  };

  const handleRequestOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await requestResetOtp(resetEmail, false);
  };

  const handleVerifyOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setForgotInfo(null);

    const cleanedOtp = otpCode.replace(/\D/g, '').slice(0, 6);
    if (cleanedOtp.length !== 6) {
      setError('Please enter the 6-digit verification code.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: resetEmail, otp: cleanedOtp }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        resetToken?: string;
        error?: string;
      };

      if (!res.ok || !data.ok || !data.resetToken) {
        setError(data.error || 'Invalid or expired verification code.');
        return;
      }

      setResetToken(data.resetToken);
      setForgotStep('password');
    } catch {
      setError('Unable to verify code. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match. Please re-enter to confirm.');
      return;
    }

    if (!resetToken) {
      setError('Your reset session expired. Please verify a new code.');
      setForgotStep('email');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: resetEmail,
          resetToken,
          newPassword,
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        setError(data.error || 'Unable to reset password.');
        return;
      }

      setEmail(resetEmail);
      setPassword('');
      exitForgotFlow(
        'login',
        data.message || 'Password updated. Sign in with your new password.'
      );
    } catch {
      setError('Unable to save new password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const forgotSteps: Array<{ key: ForgotStep; label: string }> = [
    { key: 'email', label: '1. Email' },
    { key: 'otp', label: '2. Verify OTP' },
    { key: 'password', label: '3. New Password' },
  ];
  const currentForgotStepIndex = forgotSteps.findIndex((s) => s.key === forgotStep);

  return (
    <div className="min-h-screen bg-canvas flex flex-col justify-center px-4 py-12 sm:py-16 relative">
      <div className="fixed top-4 right-4 sm:top-6 sm:right-6 z-20">
        <ThemeToggle variant="pill" />
      </div>
      <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        {/* Left column: Editorial overview */}
        <div className="lg:col-span-6 space-y-8">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 text-ink">
              <Asterisk className="w-5 h-5 text-primary stroke-[2.25]" />
              <span className="font-display text-xl font-medium tracking-[-0.02em]">
                Verity QA
              </span>
            </div>
            <h1 className="font-display text-4xl sm:text-5xl font-medium tracking-[-0.025em] text-ink text-balance leading-[1.08]">
              Automated Playwright QA in real cloud browsers
            </h1>
            <p className="text-base text-body leading-relaxed max-w-lg">
              Connect your GitHub repositories, synthesize and refine Playwright test suites with natural-language prompts, execute in Browserbase, and archive every run in PostgreSQL.
            </p>
          </div>

          <div className="space-y-3 pt-4 border-t border-hairline">
            <div className="flex items-start gap-3.5 p-4 rounded-xl bg-surface-card/70 border border-hairline-soft">
              <GitBranch className="w-4 h-4 text-primary shrink-0 mt-1" />
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-ink">
                  Direct GitHub repository picker
                </p>
                <p className="text-xs text-muted leading-relaxed">
                  Connect GitHub via OAuth to browse and inspect any public or private repository without managing Personal Access Tokens.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 p-4 rounded-xl bg-surface-card/70 border border-hairline-soft">
              <FileCode2 className="w-4 h-4 text-primary shrink-0 mt-1" />
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-ink">
                  Review, prompt-edit, and select every test case
                </p>
                <p className="text-xs text-muted leading-relaxed">
                  Inspect generated Playwright scripts, adjust any test with a prompt or manual step editor, and choose individual or full suites.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 p-4 rounded-xl bg-surface-dark border border-white/10 text-on-dark">
              <MonitorPlay className="w-4 h-4 text-accent-teal shrink-0 mt-1" />
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-on-dark">
                  Live Browserbase logs, recordings &amp; QA reports
                </p>
                <p className="text-xs text-on-dark-soft leading-relaxed">
                  Watch live cloud browser execution, scrub visual recordings, and export stakeholder HTML, PDF, Markdown, or JUnit reports.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right column: Auth form */}
        <div className="lg:col-span-6">
          <div className="bg-surface-soft border border-hairline rounded-xl p-6 sm:p-8 space-y-6">
            {mode === 'forgot' ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-2xl font-medium tracking-[-0.02em] text-ink">
                    Reset your password
                  </h2>
                  <button
                    type="button"
                    onClick={() => exitForgotFlow('login')}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink transition-colors whitespace-nowrap"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to sign in</span>
                  </button>
                </div>

                {/* 3-step indicator */}
                <div className="grid grid-cols-3 gap-2 pt-1">
                  {forgotSteps.map((step, index) => {
                    const isCompleted = index < currentForgotStepIndex;
                    const isCurrent = index === currentForgotStepIndex;
                    return (
                      <div
                        key={step.key}
                        className={`px-2.5 py-2 rounded-lg border text-xs font-medium text-center transition-colors ${
                          isCurrent
                            ? 'bg-canvas border-primary/50 text-ink'
                            : isCompleted
                              ? 'bg-success-bg border-success-border text-success-text'
                              : 'bg-surface-card/60 border-hairline text-muted'
                        }`}
                      >
                        {step.label}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="font-display text-2xl font-medium tracking-[-0.02em] text-ink">
                  {mode === 'login' ? 'Sign in to workspace' : 'Create your account'}
                </h2>
                <div className="inline-flex items-center gap-1 p-1 bg-surface-card rounded-lg border border-hairline shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError(null);
                      setSuccessNotice(null);
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      mode === 'login'
                        ? 'bg-canvas text-ink'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup');
                      setError(null);
                      setSuccessNotice(null);
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      mode === 'signup'
                        ? 'bg-canvas text-ink'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    Sign up
                  </button>
                </div>
              </div>
            )}

            {!databaseConfigured && (
              <div
                role="alert"
                className="p-4 rounded-lg bg-surface-card border border-accent-amber/50 text-xs text-body-strong leading-relaxed space-y-3"
              >
                <div className="flex items-start gap-2.5">
                  <Database className="w-4 h-4 text-warning-text shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-medium text-ink">PostgreSQL secret required in AI Studio</p>
                    <p>
                      Click the <strong>Settings gear icon</strong> in the top-right <strong>AI Studio toolbar</strong> (outside this app preview), open <strong>Secrets</strong>, and add a secret named{' '}
                      <span className="font-mono font-medium text-ink">DATABASE_URL</span> with your PostgreSQL connection string.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRetryDb()}
                  disabled={checkingDb}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-canvas border border-hairline rounded-lg hover:bg-surface-soft disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingDb ? 'animate-spin' : ''}`} />
                  <span>{checkingDb ? 'Checking connection...' : 'Check Database Connection'}</span>
                </button>
              </div>
            )}

            {databaseError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-lg bg-error-bg border border-error-border text-xs text-error-text"
              >
                <AlertCircle className="w-4 h-4 text-error shrink-0 mt-0.5" />
                <span>Database connection error: {databaseError}</span>
              </div>
            )}

            {successNotice && mode === 'login' && (
              <div
                role="status"
                className="flex items-start gap-2.5 p-3.5 rounded-lg bg-success-bg border border-success-border text-xs text-success-text"
              >
                <CheckCircle2 className="w-4 h-4 text-success-icon shrink-0 mt-0.5" />
                <span>{successNotice}</span>
              </div>
            )}

            {/* LOGIN / SIGNUP FORM */}
            {mode !== 'forgot' && (
              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'signup' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-name"
                      className="block text-xs font-medium text-body-strong"
                    >
                      Full Name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Morgan"
                      autoComplete="name"
                      className="w-full h-10 px-3.5 text-sm bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-email"
                    className="block text-xs font-medium text-body-strong"
                  >
                    Work Email
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    autoComplete="email"
                    className="w-full h-10 px-3.5 text-sm bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="auth-password"
                      className="block text-xs font-medium text-body-strong"
                    >
                      Password
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={enterForgotFlow}
                        className="text-xs font-medium text-primary hover:text-primary-active transition-colors"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={mode === 'signup' ? 8 : 1}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        mode === 'signup' ? 'Minimum 8 characters' : 'Enter your password'
                      }
                      autoComplete={
                        mode === 'signup' ? 'new-password' : 'current-password'
                      }
                      className="w-full h-10 pl-3.5 pr-10 text-sm bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted-soft hover:text-ink"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 p-3 rounded-lg bg-error-bg border border-error-border text-xs text-error-text"
                  >
                    <AlertCircle className="w-4 h-4 text-error shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || !databaseConfigured}
                  className="w-full h-10 inline-flex items-center justify-center gap-2 px-5 text-sm font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active disabled:bg-primary-disabled disabled:text-muted disabled:cursor-not-allowed transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-soft"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{mode === 'login' ? 'Sign in' : 'Create account'}</span>
                </button>
              </form>
            )}

            {/* FORGOT PASSWORD STEP 1: ENTER EMAIL */}
            {mode === 'forgot' && forgotStep === 'email' && (
              <form onSubmit={handleRequestOtpSubmit} className="space-y-4">
                <p className="text-xs text-body leading-relaxed">
                  Enter the email address associated with your workspace account. We&apos;ll issue a 6-digit verification code so you can set a new password.
                </p>

                <div className="space-y-1.5">
                  <label
                    htmlFor="reset-email"
                    className="block text-xs font-medium text-body-strong"
                  >
                    Account Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-muted-soft absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="reset-email"
                      type="email"
                      required
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="you@company.com"
                      autoComplete="email"
                      className="w-full h-10 pl-9 pr-3.5 text-sm bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
                    />
                  </div>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 p-3 rounded-lg bg-error-bg border border-error-border text-xs text-error-text"
                  >
                    <AlertCircle className="w-4 h-4 text-error shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || !databaseConfigured}
                  className="w-full h-10 inline-flex items-center justify-center gap-2 px-5 text-sm font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active disabled:bg-primary-disabled disabled:text-muted disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Send Verification Code</span>
                </button>
              </form>
            )}

            {/* FORGOT PASSWORD STEP 2: ENTER OTP */}
            {mode === 'forgot' && forgotStep === 'otp' && (
              <form onSubmit={handleVerifyOtpSubmit} className="space-y-4">
                <div className="p-3.5 rounded-lg bg-surface-card border border-hairline text-xs text-body space-y-1.5 leading-relaxed">
                  <div className="flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    <div>
                      <p className="font-medium text-ink">
                        {forgotInfo || 'Verification code issued'}
                      </p>
                      <p className="text-muted mt-0.5">
                        Account: <span className="font-mono text-ink">{resetEmail}</span>
                      </p>
                      <p className="text-muted mt-1">
                        Fallback verification OTP:{' '}
                        <span className="font-mono font-semibold text-ink">123456</span>
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="reset-otp"
                    className="block text-xs font-medium text-body-strong"
                  >
                    6-Digit Verification Code
                  </label>
                  <input
                    id="reset-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) =>
                      setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    placeholder="123456"
                    className="w-full h-11 px-3.5 text-center font-mono text-lg tracking-[0.35em] bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
                  />
                </div>

                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 p-3 rounded-lg bg-error-bg border border-error-border text-xs text-error-text"
                  >
                    <AlertCircle className="w-4 h-4 text-error shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || otpCode.length !== 6}
                  className="w-full h-10 inline-flex items-center justify-center gap-2 px-5 text-sm font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active disabled:bg-primary-disabled disabled:text-muted disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Verify Code</span>
                </button>

                <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                  <button
                    type="button"
                    disabled={resendingOtp || loading}
                    onClick={() => void requestResetOtp(resetEmail, true)}
                    className="font-medium text-primary hover:text-primary-active disabled:opacity-50 transition-colors"
                  >
                    {resendingOtp ? 'Resending...' : 'Resend code'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotStep('email');
                      setError(null);
                      setForgotInfo(null);
                    }}
                    className="text-muted hover:text-ink transition-colors"
                  >
                    Change email
                  </button>
                </div>
              </form>
            )}

            {/* FORGOT PASSWORD STEP 3: SET NEW PASSWORD */}
            {mode === 'forgot' && forgotStep === 'password' && (
              <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
                <div className="flex items-center gap-2 p-3 rounded-lg bg-success-bg border border-success-border text-xs text-success-text">
                  <KeyRound className="w-4 h-4 text-success-icon shrink-0" />
                  <span>
                    Code verified for <span className="font-mono font-medium">{resetEmail}</span>. Set your new password below.
                  </span>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="reset-new-password"
                    className="block text-xs font-medium text-body-strong"
                  >
                    New Password
                  </label>
                  <div className="relative">
                    <input
                      id="reset-new-password"
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      maxLength={128}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      autoComplete="new-password"
                      className="w-full h-10 pl-3.5 pr-10 text-sm bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((v) => !v)}
                      aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted-soft hover:text-ink"
                    >
                      {showNewPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="reset-confirm-password"
                    className="block text-xs font-medium text-body-strong"
                  >
                    Confirm New Password
                  </label>
                  <input
                    id="reset-confirm-password"
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    maxLength={128}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your new password"
                    autoComplete="new-password"
                    className="w-full h-10 px-3.5 text-sm bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
                  />
                </div>

                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 p-3 rounded-lg bg-error-bg border border-error-border text-xs text-error-text"
                  >
                    <AlertCircle className="w-4 h-4 text-error shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-10 inline-flex items-center justify-center gap-2 px-5 text-sm font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active disabled:bg-primary-disabled disabled:text-muted disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Set New Password</span>
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
