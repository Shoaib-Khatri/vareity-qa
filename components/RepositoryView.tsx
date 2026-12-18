'use client';

import React, { useState } from 'react';
import {
  Globe,
  Loader2,
  FolderTree,
  FileText,
  ArrowRight,
  AlertCircle,
  Sparkles,
  CheckCircle2,
  RefreshCw,
  Search,
  Lock,
  Clock,
} from 'lucide-react';
import type {
  AuthUser,
  CodebaseAnalysis,
  GitHubRepoItem,
  SavedProjectSummary,
} from '@/lib/types';
import ConnectGitHubButton from './ConnectGitHubButton';
import GitHubIcon from './GitHubIcon';

interface RepositoryViewProps {
  user: AuthUser;
  authToken: string | null;
  githubOAuthConfigured: boolean;
  githubCallbackUrl: string;
  githubRepos: GitHubRepoItem[];
  loadingRepos: boolean;
  reposError: string | null;
  savedProjects: SavedProjectSummary[];
  repoUrl: string;
  branch: string;
  targetUrl: string;
  analysis: CodebaseAnalysis | null;
  analyzing: boolean;
  generating: boolean;
  error: string | null;
  onRepoUrlChange: (value: string) => void;
  onBranchChange: (value: string) => void;
  onTargetUrlChange: (value: string) => void;
  onAnalyze: (override?: { repoUrl: string; branch?: string; targetUrl?: string }) => Promise<void>;
  onGenerateTests: (focusPrompt: string, count: number) => Promise<void>;
  onGitHubConnected: () => Promise<void>;
  onDisconnectGitHub: () => Promise<void>;
  onRefreshRepos: () => Promise<void>;
  onLoadSavedProject: (projectId: string) => Promise<void>;
  onOpenSettings: () => void;
}

export default function RepositoryView({
  user,
  authToken,
  githubOAuthConfigured,
  githubCallbackUrl,
  githubRepos,
  loadingRepos,
  reposError,
  savedProjects,
  repoUrl,
  branch,
  targetUrl,
  analysis,
  analyzing,
  generating,
  error,
  onRepoUrlChange,
  onBranchChange,
  onTargetUrlChange,
  onAnalyze,
  onGenerateTests,
  onGitHubConnected,
  onDisconnectGitHub,
  onRefreshRepos,
  onLoadSavedProject,
  onOpenSettings,
}: RepositoryViewProps) {
  const [selectedFilePath, setSelectedFilePath] = useState<string>('');
  const [focusPrompt, setFocusPrompt] = useState<string>('');
  const [testCount, setTestCount] = useState<number>(5);
  const [repoSearch, setRepoSearch] = useState<string>('');
  const [repoVisibility, setRepoVisibility] = useState<'all' | 'public' | 'private'>('all');

  const activeSnippet =
    analysis?.fileSnippets.find((f) => f.path === selectedFilePath) ||
    analysis?.fileSnippets[0] ||
    null;

  const filteredRepos = githubRepos.filter((r) => {
    if (repoVisibility === 'public' && r.private) return false;
    if (repoVisibility === 'private' && !r.private) return false;
    const q = repoSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      r.fullName.toLowerCase().includes(q) ||
      r.description.toLowerCase().includes(q) ||
      r.language.toLowerCase().includes(q)
    );
  });

  const handleSubmitAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    await onAnalyze();
  };

  const handleSelectGitHubRepo = async (repo: GitHubRepoItem) => {
    const resolvedTarget = repo.homepage
      ? repo.homepage.startsWith('http')
        ? repo.homepage
        : `https://${repo.homepage}`
      : targetUrl;

    onRepoUrlChange(repo.htmlUrl || `https://github.com/${repo.fullName}`);
    onBranchChange(repo.defaultBranch);
    if (resolvedTarget) onTargetUrlChange(resolvedTarget);

    await onAnalyze({
      repoUrl: repo.fullName,
      branch: repo.defaultBranch,
      targetUrl: resolvedTarget,
    });
  };

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      {/* Intro Section */}
      <section className="space-y-2.5">
        <h1 className="font-display text-3xl sm:text-4xl font-medium tracking-[-0.025em] text-ink text-balance leading-[1.12]">
          Select a GitHub repository to analyze and test
        </h1>
        <p className="text-sm sm:text-base text-body max-w-3xl leading-relaxed">
          Connect your GitHub account to pick from all your available repositories with one click—no Personal Access Token needed—or enter any repository URL directly.
        </p>
      </section>

      {/* Connected GitHub Repository Picker */}
      <section className="bg-surface-soft border border-hairline rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-hairline flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5 min-w-0">
            <h2 className="font-display text-xl font-medium tracking-[-0.015em] text-ink">
              GitHub Repositories
            </h2>
            <p className="text-xs text-muted">
              {user.githubConnected
                ? `Connected as @${user.githubUsername || 'github-user'} · ${githubRepos.length} repositories available`
                : 'Connect GitHub via OAuth to browse and select your public and private repositories.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {user.githubConnected ? (
              <>
                <button
                  type="button"
                  onClick={() => void onRefreshRepos()}
                  disabled={loadingRepos}
                  className="inline-flex items-center gap-1.5 px-3.5 h-9 text-xs font-medium text-ink bg-canvas border border-hairline rounded-lg hover:bg-surface-card disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingRepos ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onDisconnectGitHub()}
                  className="inline-flex items-center gap-1.5 px-3.5 h-9 text-xs font-medium text-muted bg-canvas border border-hairline rounded-lg hover:text-error-text hover:border-error-border hover:bg-error-bg transition-colors whitespace-nowrap"
                >
                  <GitHubIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>Disconnect</span>
                </button>
              </>
            ) : (
              <ConnectGitHubButton
                authToken={authToken}
                connected={false}
                onConnected={onGitHubConnected}
              />
            )}
          </div>
        </div>

        {/* Not Connected State */}
        {!user.githubConnected && (
          <div className="px-6 py-5 bg-canvas/60 space-y-3">
            <p className="text-xs text-body leading-relaxed">
              Connecting GitHub grants read access to list your repositories and inspect routes, pages, and components automatically. Your OAuth token is encrypted and stored in PostgreSQL for your account.
            </p>
            {!githubOAuthConfigured && (
              <div className="p-4 rounded-lg bg-surface-card border border-accent-amber/40 text-xs text-body-strong space-y-1">
                <p className="font-medium text-ink">GitHub OAuth App setup required</p>
                <p>
                  Add <span className="font-mono text-ink">GITHUB_CLIENT_ID</span> and{' '}
                  <span className="font-mono text-ink">GITHUB_CLIENT_SECRET</span> in{' '}
                  <strong>AI Studio Settings (gear icon) &gt; Secrets</strong>, and set the GitHub OAuth callback URL to{' '}
                  <span className="font-mono break-all text-ink">
                    {typeof window !== 'undefined'
                      ? `${window.location.origin}/auth/callback`
                      : githubCallbackUrl}
                  </span>
                  .
                </p>
              </div>
            )}
          </div>
        )}

        {/* Connected State: Searchable Repository List */}
        {user.githubConnected && (
          <div>
            <div className="px-6 py-3 border-b border-hairline bg-surface-card/50 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-3.5 h-3.5 text-muted-soft absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={repoSearch}
                  onChange={(e) => setRepoSearch(e.target.value)}
                  placeholder="Search repositories by name, language, or description..."
                  className="w-full h-9 pl-8 pr-3 text-xs bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
                />
              </div>

              <div className="inline-flex items-center gap-0.5 p-1 bg-surface-card border border-hairline rounded-lg">
                {(['all', 'public', 'private'] as const).map((vis) => (
                  <button
                    key={vis}
                    type="button"
                    onClick={() => setRepoVisibility(vis)}
                    className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                      repoVisibility === vis
                        ? 'bg-canvas text-ink'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    {vis}
                  </button>
                ))}
              </div>
            </div>

            {reposError && (
              <div className="mx-6 my-4 flex items-center justify-between gap-3 p-3.5 rounded-lg bg-error-bg border border-error-border text-xs text-error-text">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-error shrink-0" />
                  <span>{reposError}</span>
                </div>
                <ConnectGitHubButton
                  authToken={authToken}
                  connected={true}
                  onConnected={onGitHubConnected}
                  label="Reconnect"
                />
              </div>
            )}

            {loadingRepos ? (
              <div className="p-6 space-y-3 bg-canvas">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-12 bg-surface-card rounded-lg animate-pulse" />
                ))}
              </div>
            ) : filteredRepos.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted bg-canvas">
                No GitHub repositories match your filter.
              </div>
            ) : (
              <div className="divide-y divide-hairline-soft max-h-72 overflow-y-auto bg-canvas">
                {filteredRepos.map((repo) => {
                  const isCurrent = analysis?.fullName === repo.fullName;
                  return (
                    <div
                      key={repo.id}
                      className={`px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-surface-soft/70 transition-colors ${
                        isCurrent ? 'bg-surface-card/60' : ''
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <GitHubIcon className="w-4 h-4 text-ink/80 shrink-0" />
                          <span className="text-sm font-medium text-ink font-mono truncate">
                            {repo.fullName}
                          </span>
                          {repo.private && (
                            <Lock
                              className="w-3 h-3 text-muted-soft shrink-0"
                              aria-label="Private repository"
                            />
                          )}
                        </div>
                        {repo.description && (
                          <p className="text-xs text-muted truncate max-w-2xl">
                            {repo.description}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-muted-soft font-mono">
                          <span>{repo.private ? 'Private' : 'Public'}</span>
                          <span aria-hidden="true">·</span>
                          <span>{repo.language}</span>
                          <span aria-hidden="true">·</span>
                          <span>{repo.defaultBranch}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            Updated {new Date(repo.updatedAt).toLocaleDateString()}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={analyzing}
                        onClick={() => void handleSelectGitHubRepo(repo)}
                        className="px-3.5 py-1.5 text-xs font-medium text-ink bg-surface-card border border-hairline rounded-lg hover:bg-surface-cream-strong disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                      >
                        {analyzing && repoUrl.includes(repo.fullName)
                          ? 'Analyzing...'
                          : isCurrent
                            ? 'Re-analyze'
                            : 'Select & Analyze'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Manual URL / Branch / Staging URL Override Form */}
      <section className="bg-surface-card border border-hairline rounded-xl p-6 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-medium tracking-[-0.015em] text-ink">
            Analyze by URL or Configure Target Environment
          </h2>
          {savedProjects.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <Clock className="w-3.5 h-3.5 text-muted-soft" />
              <span>Saved:</span>
              {savedProjects.slice(0, 4).map((proj) => (
                <button
                  key={proj.id}
                  type="button"
                  onClick={() => void onLoadSavedProject(proj.id)}
                  className="inline-flex items-center gap-1 font-mono text-primary hover:text-primary-active underline decoration-primary/40 underline-offset-2"
                >
                  <GitHubIcon className="w-3 h-3 shrink-0" />
                  <span>{proj.fullName}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <form onSubmit={handleSubmitAnalyze} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-6 space-y-1.5">
              <label
                htmlFor="github-repo-url"
                className="block text-xs font-medium text-body-strong"
              >
                GitHub Repository URL
              </label>
              <div className="relative">
                <GitHubIcon className="w-4 h-4 text-muted-soft absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="github-repo-url"
                  type="text"
                  value={repoUrl}
                  onChange={(e) => onRepoUrlChange(e.target.value)}
                  placeholder="https://github.com/owner/repository"
                  className="w-full h-10 pl-9 pr-3.5 text-sm bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
                  required
                />
              </div>
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <label
                htmlFor="github-branch"
                className="block text-xs font-medium text-body-strong"
              >
                Branch (optional)
              </label>
              <input
                id="github-branch"
                type="text"
                value={branch}
                onChange={(e) => onBranchChange(e.target.value)}
                placeholder="main"
                className="w-full h-10 px-3.5 text-sm font-mono bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
              />
            </div>

            <div className="md:col-span-4 space-y-1.5">
              <label
                htmlFor="target-app-url"
                className="block text-xs font-medium text-body-strong"
              >
                Live / Staging URL for Execution
              </label>
              <div className="relative">
                <Globe className="w-4 h-4 text-muted-soft absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="target-app-url"
                  type="url"
                  value={targetUrl}
                  onChange={(e) => onTargetUrlChange(e.target.value)}
                  placeholder="https://your-app.example.com"
                  className="w-full h-10 pl-9 pr-3.5 text-sm bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={analyzing || !repoUrl.trim()}
              className="inline-flex items-center justify-center gap-2 px-5 h-10 text-sm font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active disabled:bg-primary-disabled disabled:text-muted disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-card"
            >
              {analyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Analyzing Repository</span>
                </>
              ) : (
                <>
                  <FolderTree className="w-4 h-4" />
                  <span>Analyze Codebase</span>
                </>
              )}
            </button>
          </div>
        </form>

        {error && (
          <div
            role="alert"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg bg-error-bg border border-error-border text-sm text-error-text"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-error shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
            {(error.toLowerCase().includes('token') ||
              error.toLowerCase().includes('private') ||
              error.toLowerCase().includes('rate limit')) && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="text-xs font-medium text-error-text underline hover:text-ink whitespace-nowrap shrink-0 self-start sm:self-center"
              >
                Open Settings
              </button>
            )}
          </div>
        )}
      </section>

      {/* Codebase Analysis Results */}
      {analyzing && !analysis && (
        <section className="bg-surface-soft border border-hairline rounded-xl p-6 space-y-4">
          <div className="h-5 w-56 bg-surface-card rounded animate-pulse" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 pt-2">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="space-y-2">
                <div className="h-3 w-20 bg-surface-card rounded animate-pulse" />
                <div className="h-6 w-28 bg-surface-cream-strong rounded animate-pulse" />
              </div>
            ))}
          </div>
        </section>
      )}

      {analysis && (
        <div className="space-y-6">
          {/* Summary Strip */}
          <section className="bg-surface-soft border border-hairline rounded-xl p-6 sm:p-7 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-hairline">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 text-xs text-success-icon font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Codebase indexed and saved to PostgreSQL</span>
                </div>
                <h2 className="font-display text-2xl font-medium tracking-[-0.02em] text-ink flex items-center gap-2 min-w-0">
                  <GitHubIcon className="w-5 h-5 text-ink/85 shrink-0" />
                  <span className="truncate">{analysis.fullName}</span>
                </h2>
                <p className="text-sm text-body">{analysis.description}</p>
              </div>
              <div className="text-xs text-muted font-mono tabular-nums shrink-0">
                Branch: {analysis.branch}
                {analysis.rateLimitRemaining !== undefined && (
                  <> · GitHub API quota: {analysis.rateLimitRemaining}</>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
              <div>
                <p className="text-xs text-muted">Detected Framework</p>
                <p className="mt-1 text-base font-medium text-ink">
                  {analysis.framework}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted">Primary Language</p>
                <p className="mt-1 text-base font-medium text-ink">
                  {analysis.primaryLanguage}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted">Files Scanned</p>
                <p className="mt-1 text-base font-medium font-mono tabular-nums text-ink">
                  {analysis.totalFiles}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted">Routes Discovered</p>
                <p className="mt-1 text-base font-medium font-mono tabular-nums text-ink">
                  {analysis.discoveredRoutes.length}
                </p>
              </div>
            </div>

            {/* Routes & Dark Code-Window Source Explorer */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-5 border-t border-hairline">
              <div className="lg:col-span-5 space-y-5">
                <div className="space-y-2">
                  <h3 className="text-sm font-medium text-ink">
                    Discovered Routes
                  </h3>
                  <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs font-mono text-body">
                    {analysis.discoveredRoutes.map((route) => (
                      <span key={route} className="text-body-strong">
                        {route}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="text-sm font-medium text-ink">
                    Indexed Source Files ({analysis.fileSnippets.length})
                  </h3>
                  <div className="bg-canvas border border-hairline rounded-lg divide-y divide-hairline-soft max-h-64 overflow-y-auto">
                    {analysis.fileSnippets.map((file) => {
                      const isSelected = activeSnippet?.path === file.path;
                      return (
                        <button
                          key={file.path}
                          type="button"
                          onClick={() => setSelectedFilePath(file.path)}
                          className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left text-xs transition-colors ${
                            isSelected
                              ? 'bg-surface-card text-ink font-medium'
                              : 'text-body hover:bg-surface-soft'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0 font-mono truncate">
                            <FileText
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isSelected ? 'text-primary' : 'text-muted-soft'
                              }`}
                            />
                            <span className="truncate">{file.path}</span>
                          </span>
                          <span className="font-mono text-muted-soft tabular-nums shrink-0">
                            {(file.size / 1024).toFixed(1)} KB
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 flex flex-col">
                <div className="flex items-center justify-between pb-2">
                  <h3 className="text-sm font-medium text-ink">
                    Source Context Preview
                  </h3>
                  {activeSnippet && (
                    <span className="text-xs font-mono text-muted truncate max-w-xs">
                      {activeSnippet.path}
                    </span>
                  )}
                </div>
                <div className="flex-1 bg-surface-dark text-on-dark rounded-xl border border-[#2d2a26] p-5 overflow-auto max-h-80">
                  <pre className="text-xs font-mono leading-relaxed whitespace-pre-wrap break-words text-on-dark/90">
                    {activeSnippet
                      ? activeSnippet.snippet
                      : 'Select an indexed file to inspect its source context.'}
                  </pre>
                </div>
              </div>
            </div>
          </section>

          {/* AI Test Generation Controls (Dark Editorial Band) */}
          <section className="bg-surface-dark border border-white/10 text-on-dark rounded-xl p-6 sm:p-8 space-y-5">
            <div className="space-y-1.5">
              <h2 className="font-display text-2xl font-medium tracking-[-0.02em] text-on-dark">
                Generate Playwright Test Suite
              </h2>
              <p className="text-sm text-on-dark-soft max-w-2xl leading-relaxed">
                AI synthesizes end-to-end Playwright scripts from the analyzed codebase and saves them to your PostgreSQL suite. Review, prompt-edit, and select any test before running in Browserbase.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <div className="md:col-span-7 space-y-1.5">
                <label
                  htmlFor="qa-focus-prompt"
                  className="block text-xs font-medium text-on-dark-soft"
                >
                  Optional Testing Focus or Scenarios
                </label>
                <input
                  id="qa-focus-prompt"
                  type="text"
                  value={focusPrompt}
                  onChange={(e) => setFocusPrompt(e.target.value)}
                  placeholder="e.g., Verify top navigation links, search bar results, and sign-up form validation"
                  className="w-full h-10 px-3.5 text-sm bg-surface-dark-soft border border-[#34312d] rounded-lg text-on-dark placeholder:text-on-dark-soft/60 focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/25"
                />
              </div>

              <div className="md:col-span-2 space-y-1.5">
                <label
                  htmlFor="qa-test-count"
                  className="block text-xs font-medium text-on-dark-soft"
                >
                  Test Cases
                </label>
                <select
                  id="qa-test-count"
                  value={testCount}
                  onChange={(e) => setTestCount(Number(e.target.value))}
                  className="w-full h-10 px-3 text-sm bg-surface-dark-soft border border-[#34312d] rounded-lg text-on-dark focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/25"
                >
                  <option value={3}>3 tests</option>
                  <option value={5}>5 tests</option>
                  <option value={7}>7 tests</option>
                  <option value={10}>10 tests</option>
                </select>
              </div>

              <div className="md:col-span-3">
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => onGenerateTests(focusPrompt, testCount)}
                  className="w-full h-10 inline-flex items-center justify-center gap-2 px-5 text-sm font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-dark"
                >
                  {generating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Generating...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Generate Tests</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
