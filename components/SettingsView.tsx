'use client';

import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  KeyRound,
  Cloud,
  Sliders,
  Trash2,
} from 'lucide-react';
import type { AgentSettings, AuthUser } from '@/lib/types';
import ConnectGitHubButton from './ConnectGitHubButton';
import GitHubIcon from './GitHubIcon';

type SettingsSubTab = 'github' | 'browserbase' | 'execution';

interface ServerStatus {
  geminiConfigured: boolean;
  databaseConfigured: boolean;
  githubOAuthConfigured: boolean;
  githubCallbackUrl: string;
  serverGithubTokenConfigured: boolean;
  serverBrowserbaseConfigured: boolean;
}

interface SettingsViewProps {
  user: AuthUser;
  authToken: string | null;
  settings: AgentSettings;
  serverStatus: ServerStatus | null;
  onSaveSettings: (
    next: AgentSettings,
    clearFlags?: { clearGithubPat?: boolean; clearBrowserbaseApiKey?: boolean }
  ) => Promise<void>;
  onGitHubConnected: () => Promise<void>;
  onDisconnectGitHub: () => Promise<void>;
}

interface VerificationState {
  loading: boolean;
  connected?: boolean;
  message?: string;
}

export default function SettingsView({
  user,
  authToken,
  settings,
  serverStatus,
  onSaveSettings,
  onGitHubConnected,
  onDisconnectGitHub,
}: SettingsViewProps) {
  const [activeSubTab, setActiveSubTab] = useState<SettingsSubTab>('github');
  const [draft, setDraft] = useState<AgentSettings>(settings);
  const [showGithubToken, setShowGithubToken] = useState(false);
  const [showBrowserbaseKey, setShowBrowserbaseKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [githubCheck, setGithubCheck] = useState<VerificationState>({ loading: false });
  const [browserbaseCheck, setBrowserbaseCheck] = useState<VerificationState>({ loading: false });

  const buildAuthHeaders = (): Record<string, string> => {
    const h: Record<string, string> = {};
    if (authToken) h['Authorization'] = `Bearer ${authToken}`;
    return h;
  };

  const handleSave = async (
    e?: React.FormEvent,
    clearFlags?: { clearGithubPat?: boolean; clearBrowserbaseApiKey?: boolean }
  ) => {
    if (e) e.preventDefault();
    setSaving(true);
    setSaveError(null);
    try {
      await onSaveSettings(draft, clearFlags);
      setDraft((prev) => ({
        ...prev,
        githubToken: '',
        browserbaseApiKey: '',
      }));
      setSavedNotice('Settings encrypted and saved in PostgreSQL.');
      setTimeout(() => setSavedNotice(null), 3500);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyGithub = async () => {
    setGithubCheck({ loading: true });
    try {
      const headers = buildAuthHeaders();
      if (draft.githubToken) headers['x-github-token'] = draft.githubToken;

      const res = await fetch('/api/settings/verify-github', {
        method: 'POST',
        credentials: 'include',
        headers,
      });
      const data = (await res.json()) as { connected?: boolean; message?: string };
      setGithubCheck({
        loading: false,
        connected: Boolean(data.connected),
        message: data.message || 'Verification completed.',
      });
    } catch {
      setGithubCheck({
        loading: false,
        connected: false,
        message: 'Network error while verifying GitHub connection.',
      });
    }
  };

  const handleVerifyBrowserbase = async () => {
    setBrowserbaseCheck({ loading: true });
    try {
      const headers = buildAuthHeaders();
      if (draft.browserbaseApiKey) headers['x-browserbase-api-key'] = draft.browserbaseApiKey;
      if (draft.browserbaseProjectId) {
        headers['x-browserbase-project-id'] = draft.browserbaseProjectId;
      }

      const res = await fetch('/api/settings/verify-browserbase', {
        method: 'POST',
        credentials: 'include',
        headers,
      });
      const data = (await res.json()) as { connected?: boolean; message?: string };
      setBrowserbaseCheck({
        loading: false,
        connected: Boolean(data.connected),
        message: data.message || 'Verification completed.',
      });
    } catch {
      setBrowserbaseCheck({
        loading: false,
        connected: false,
        message: 'Network error while verifying Browserbase credentials.',
      });
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="space-y-1.5">
        <h1 className="font-display text-3xl font-medium tracking-[-0.02em] text-ink">
          API Keys &amp; Execution Settings
        </h1>
        <p className="text-sm text-body leading-relaxed">
          Manage your GitHub OAuth connection, Browserbase cloud browser keys, and runner defaults. Credentials are encrypted with AES-256-GCM and saved per account in PostgreSQL.
        </p>
      </div>

      {/* Interactive Sub-Tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-surface-card border border-hairline rounded-lg">
        <button
          type="button"
          onClick={() => setActiveSubTab('github')}
          className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeSubTab === 'github'
              ? 'bg-canvas text-ink shadow-xs'
              : 'text-muted hover:text-ink'
          }`}
        >
          <KeyRound className={`w-3.5 h-3.5 ${activeSubTab === 'github' ? 'text-primary' : ''}`} />
          <span>GitHub Connection</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('browserbase')}
          className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeSubTab === 'browserbase'
              ? 'bg-canvas text-ink shadow-xs'
              : 'text-muted hover:text-ink'
          }`}
        >
          <Cloud className={`w-3.5 h-3.5 ${activeSubTab === 'browserbase' ? 'text-primary' : ''}`} />
          <span>Browserbase Cloud</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('execution')}
          className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeSubTab === 'execution'
              ? 'bg-canvas text-ink shadow-xs'
              : 'text-muted hover:text-ink'
          }`}
        >
          <Sliders className={`w-3.5 h-3.5 ${activeSubTab === 'execution' ? 'text-primary' : ''}`} />
          <span>Runner Defaults</span>
        </button>
      </div>

      {savedNotice && (
        <div className="flex items-center gap-2 px-4 py-3 text-sm text-success-text bg-success-bg border border-success-border rounded-xl">
          <CheckCircle2 className="w-4 h-4 text-success-icon shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {saveError && (
        <div className="flex items-center gap-2 px-4 py-3 text-sm text-error-text bg-error-bg border border-error-border rounded-xl">
          <AlertCircle className="w-4 h-4 text-error shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      {/* Tab 1: GitHub */}
      {activeSubTab === 'github' && (
        <div className="space-y-6">
          {/* Primary: OAuth Connection */}
          <section className="bg-surface-soft border border-hairline rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <h2 className="font-display text-xl font-medium tracking-[-0.015em] text-ink">
                  GitHub Account (Recommended — No Token Required)
                </h2>
                <p className="text-sm text-body leading-relaxed">
                  {user.githubConnected
                    ? `Connected via GitHub OAuth as @${user.githubUsername || 'github-user'}. All your repositories are available in the Repository picker.`
                    : 'Connect your GitHub account with OAuth to list and select all your repositories directly without manually creating a Personal Access Token.'}
                </p>
              </div>
              {user.githubConnected ? (
                <button
                  type="button"
                  onClick={() => void onDisconnectGitHub()}
                  className="inline-flex items-center gap-1.5 px-3.5 h-9 text-xs font-medium text-error-text bg-error-bg border border-error-border rounded-lg hover:bg-error-bg-hover transition-colors whitespace-nowrap"
                >
                  <GitHubIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>Disconnect GitHub</span>
                </button>
              ) : (
                <ConnectGitHubButton
                  authToken={authToken}
                  connected={false}
                  onConnected={onGitHubConnected}
                />
              )}
            </div>

            {!serverStatus?.githubOAuthConfigured && (
              <div className="p-3.5 rounded-lg bg-canvas border border-hairline text-xs text-body space-y-1">
                <p className="font-medium text-ink">OAuth Callback URL</p>
                <p className="font-mono break-all text-muted">
                  {typeof window !== 'undefined'
                    ? `${window.location.origin}/auth/callback`
                    : serverStatus?.githubCallbackUrl || '/auth/callback'}
                </p>
              </div>
            )}
          </section>

          {/* Optional Fallback PAT */}
          <form
            onSubmit={(e) => void handleSave(e)}
            className="bg-surface-soft border border-hairline rounded-xl p-6 space-y-5"
          >
            <div className="space-y-1 pb-4 border-b border-hairline">
              <h2 className="font-display text-xl font-medium tracking-[-0.015em] text-ink">
                Optional Fallback Personal Access Token
              </h2>
              <p className="text-sm text-body">
                Only needed if you prefer a Personal Access Token over GitHub OAuth. Saved encrypted in PostgreSQL.
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="settings-github-token"
                className="block text-xs font-medium text-body-strong"
              >
                Personal Access Token{' '}
                {settings.hasSavedGithubPat && (
                  <span className="text-success-text font-normal">
                    (Saved in PostgreSQL — enter a new value to replace)
                  </span>
                )}
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    id="settings-github-token"
                    type={showGithubToken ? 'text' : 'password'}
                    value={draft.githubToken}
                    onChange={(e) => setDraft({ ...draft, githubToken: e.target.value })}
                    placeholder={
                      settings.hasSavedGithubPat
                        ? '•••••••••••••••• (stored encrypted)'
                        : 'github_pat_... or ghp_...'
                    }
                    autoComplete="off"
                    className="w-full h-10 pl-3.5 pr-10 text-sm font-mono bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowGithubToken((v) => !v)}
                    aria-label={showGithubToken ? 'Hide GitHub token' : 'Show GitHub token'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-ink"
                  >
                    {showGithubToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {settings.hasSavedGithubPat && (
                  <button
                    type="button"
                    onClick={() => void handleSave(undefined, { clearGithubPat: true })}
                    className="inline-flex items-center gap-1.5 px-3 h-10 text-xs font-medium text-body-strong bg-canvas border border-hairline rounded-lg hover:bg-surface-card transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            </div>

            {githubCheck.message && (
              <div
                className={`flex items-start gap-2.5 p-3.5 rounded-lg text-sm border ${
                  githubCheck.connected
                    ? 'bg-success-bg border-success-border text-success-text'
                    : 'bg-error-bg border-error-border text-error-text'
                }`}
              >
                {githubCheck.connected ? (
                  <CheckCircle2 className="w-4 h-4 text-success-icon shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-error shrink-0 mt-0.5" />
                )}
                <span>{githubCheck.message}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => void handleVerifyGithub()}
                disabled={githubCheck.loading}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-body-strong bg-canvas border border-hairline rounded-lg hover:bg-surface-card disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {githubCheck.loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Test GitHub Connection</span>
              </button>

              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active disabled:bg-primary-disabled disabled:text-muted transition-colors whitespace-nowrap"
              >
                {saving ? 'Saving...' : 'Save Token'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Tab 2: Browserbase */}
      {activeSubTab === 'browserbase' && (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="bg-surface-soft border border-hairline rounded-xl p-6 space-y-5"
        >
          <div className="space-y-1 pb-4 border-b border-hairline">
            <h2 className="font-display text-xl font-medium tracking-[-0.015em] text-ink">
              Browserbase Cloud Browser Credentials
            </h2>
            <p className="text-sm text-body leading-relaxed">
              Required for executing generated Playwright scripts inside remote Chromium instances with live debug view and session recording. Stored encrypted in PostgreSQL for your account.
            </p>
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="settings-bb-api-key"
                className="block text-xs font-medium text-body-strong"
              >
                Browserbase API Key{' '}
                {settings.hasSavedBrowserbaseKey && (
                  <span className="text-success-text font-normal">
                    (Saved encrypted in PostgreSQL)
                  </span>
                )}
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    id="settings-bb-api-key"
                    type={showBrowserbaseKey ? 'text' : 'password'}
                    value={draft.browserbaseApiKey}
                    onChange={(e) =>
                      setDraft({ ...draft, browserbaseApiKey: e.target.value })
                    }
                    placeholder={
                      settings.hasSavedBrowserbaseKey
                        ? '•••••••••••••••• (enter new key to replace)'
                        : 'bb_live_...'
                    }
                    autoComplete="off"
                    className="w-full h-10 pl-3.5 pr-10 text-sm font-mono bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowBrowserbaseKey((v) => !v)}
                    aria-label={
                      showBrowserbaseKey ? 'Hide Browserbase API key' : 'Show Browserbase API key'
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-ink"
                  >
                    {showBrowserbaseKey ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {settings.hasSavedBrowserbaseKey && (
                  <button
                    type="button"
                    onClick={() => void handleSave(undefined, { clearBrowserbaseApiKey: true })}
                    className="inline-flex items-center gap-1.5 px-3 h-10 text-xs font-medium text-body-strong bg-canvas border border-hairline rounded-lg hover:bg-surface-card transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="settings-bb-project-id"
                className="block text-xs font-medium text-body-strong"
              >
                Browserbase Project ID
              </label>
              <input
                id="settings-bb-project-id"
                type="text"
                value={draft.browserbaseProjectId}
                onChange={(e) =>
                  setDraft({ ...draft, browserbaseProjectId: e.target.value })
                }
                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                autoComplete="off"
                className="w-full h-10 px-3.5 text-sm font-mono bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
              />
            </div>

            {serverStatus?.serverBrowserbaseConfigured &&
              !settings.hasSavedBrowserbaseKey &&
              !draft.browserbaseApiKey && (
                <p className="text-xs text-muted">
                  Server-level Browserbase defaults are active when these fields are empty.
                </p>
              )}
          </div>

          {browserbaseCheck.message && (
            <div
              className={`flex items-start gap-2.5 p-3.5 rounded-lg text-sm border ${
                browserbaseCheck.connected
                  ? 'bg-success-bg border-success-border text-success-text'
                  : 'bg-error-bg border-error-border text-error-text'
              }`}
            >
              {browserbaseCheck.connected ? (
                <CheckCircle2 className="w-4 h-4 text-success-icon shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-error shrink-0 mt-0.5" />
              )}
              <span>{browserbaseCheck.message}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => void handleVerifyBrowserbase()}
              disabled={browserbaseCheck.loading}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-body-strong bg-canvas border border-hairline rounded-lg hover:bg-surface-card disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {browserbaseCheck.loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Test Browserbase Connection</span>
            </button>

            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active disabled:bg-primary-disabled disabled:text-muted transition-colors whitespace-nowrap"
            >
              {saving ? 'Saving...' : 'Save Browserbase Settings'}
            </button>
          </div>
        </form>
      )}

      {/* Tab 3: Runner Defaults */}
      {activeSubTab === 'execution' && (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="bg-surface-soft border border-hairline rounded-xl p-6 space-y-5"
        >
          <div className="space-y-1 pb-4 border-b border-hairline">
            <h2 className="font-display text-xl font-medium tracking-[-0.015em] text-ink">
              Cloud Browser Execution Defaults
            </h2>
            <p className="text-sm text-body leading-relaxed">
              Configure default viewport geometry, step timeouts, and step-by-step visual frame capture saved in PostgreSQL.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label
                htmlFor="settings-default-url"
                className="block text-xs font-medium text-body-strong"
              >
                Default Target Application URL
              </label>
              <input
                id="settings-default-url"
                type="url"
                value={draft.defaultTargetUrl}
                onChange={(e) => setDraft({ ...draft, defaultTargetUrl: e.target.value })}
                placeholder="https://staging.example.com"
                className="w-full h-10 px-3.5 text-sm bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="settings-viewport-preset"
                className="block text-xs font-medium text-body-strong"
              >
                Browser Viewport Size
              </label>
              <select
                id="settings-viewport-preset"
                value={`${draft.viewportWidth}x${draft.viewportHeight}`}
                onChange={(e) => {
                  const [w, h] = e.target.value.split('x').map(Number);
                  setDraft({ ...draft, viewportWidth: w, viewportHeight: h });
                }}
                className="w-full h-10 px-3 text-sm bg-canvas border border-hairline rounded-lg text-ink focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
              >
                <option value="1280x800">1280 × 800 (Standard Desktop)</option>
                <option value="1440x900">1440 × 900 (Wide Desktop)</option>
                <option value="1024x768">1024 × 768 (Compact Desktop)</option>
                <option value="390x844">390 × 844 (Mobile Viewport)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="settings-step-timeout"
                className="block text-xs font-medium text-body-strong"
              >
                Step Timeout
              </label>
              <select
                id="settings-step-timeout"
                value={draft.stepTimeoutMs}
                onChange={(e) =>
                  setDraft({ ...draft, stepTimeoutMs: Number(e.target.value) })
                }
                className="w-full h-10 px-3 text-sm bg-canvas border border-hairline rounded-lg text-ink focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
              >
                <option value={8000}>8 seconds</option>
                <option value={12000}>12 seconds</option>
                <option value={20000}>20 seconds</option>
                <option value={30000}>30 seconds</option>
              </select>
            </div>
          </div>

          <label className="flex items-start gap-3 pt-2 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.captureStepScreenshots}
              onChange={(e) =>
                setDraft({ ...draft, captureStepScreenshots: e.target.checked })
              }
              className="mt-1 w-4 h-4 rounded border-hairline accent-primary focus:ring-primary/30"
            />
            <span className="text-sm text-body">
              <span className="font-medium text-ink block">
                Capture visual frame on every Playwright step
              </span>
              <span className="text-xs text-muted">
                Records JPEG snapshots after each browser step for built-in playback scrubbing alongside Browserbase session replay.
              </span>
            </span>
          </label>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active disabled:bg-primary-disabled disabled:text-muted transition-colors whitespace-nowrap"
            >
              {saving ? 'Saving...' : 'Save Execution Defaults'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
