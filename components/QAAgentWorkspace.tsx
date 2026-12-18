'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Menu, Play } from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  type AgentSettings,
  type AuthUser,
  type CodebaseAnalysis,
  type ExecutionRun,
  type GitHubRepoItem,
  type SavedProjectSummary,
  type StepExecutionLog,
  type TestCase,
} from '@/lib/types';
import AuthScreen from './AuthScreen';
import SidebarNav, { type WorkspaceTab } from './SidebarNav';
import RepositoryView from './RepositoryView';
import TestSuiteView, { normalizeRepoKey } from './TestSuiteView';
import ExecutionView from './ExecutionView';
import HistoryView from './HistoryView';
import SettingsView from './SettingsView';
import ThemeToggle from './ThemeToggle';
import BrandLogo from './BrandLogo';

interface ServerStatus {
  geminiConfigured: boolean;
  databaseConfigured: boolean;
  githubOAuthConfigured: boolean;
  githubCallbackUrl: string;
  serverGithubTokenConfigured: boolean;
  serverBrowserbaseConfigured: boolean;
}

export default function QAAgentWorkspace() {
  const [authLoading, setAuthLoading] = useState(true);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [databaseConfigured, setDatabaseConfigured] = useState(true);
  const [databaseError, setDatabaseError] = useState<string | null>(null);
  const [serverStatus, setServerStatus] = useState<ServerStatus | null>(null);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('repository');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [settings, setSettings] = useState<AgentSettings>(DEFAULT_SETTINGS);

  const [githubRepos, setGithubRepos] = useState<GitHubRepoItem[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [reposError, setReposError] = useState<string | null>(null);
  const [savedProjects, setSavedProjects] = useState<SavedProjectSummary[]>([]);
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null);

  const [repoUrl, setRepoUrl] = useState('');
  const [branch, setBranch] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [analysis, setAnalysis] = useState<CodebaseAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [repoError, setRepoError] = useState<string | null>(null);

  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [selectedSuiteRepo, setSelectedSuiteRepo] = useState<string | null>(null);
  const [repoTargetUrls, setRepoTargetUrls] = useState<Record<string, string>>({});

  const [activeRun, setActiveRun] = useState<ExecutionRun | null>(null);
  const [runHistory, setRunHistory] = useState<ExecutionRun[]>([]);
  const [isExecuting, setIsExecuting] = useState(false);
  const [execStatusMsg, setExecStatusMsg] = useState<string | null>(null);
  const [execError, setExecError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const buildHeaders = useCallback(
    (extra?: Record<string, string>, tokenOverride?: string | null): Record<string, string> => {
      const headers: Record<string, string> = { ...(extra || {}) };
      const effectiveToken = tokenOverride !== undefined ? tokenOverride : authToken;
      if (effectiveToken) {
        headers['Authorization'] = `Bearer ${effectiveToken}`;
      }
      return headers;
    },
    [authToken]
  );

  const fetchGitHubRepos = useCallback(
    async (tokenOverride?: string | null) => {
      setLoadingRepos(true);
      setReposError(null);
      try {
        const res = await fetch('/api/github/repos', {
          credentials: 'include',
          headers: buildHeaders(undefined, tokenOverride),
        });
        const data = (await res.json()) as {
          connected?: boolean;
          repos?: GitHubRepoItem[];
          error?: string;
        };
        if (!res.ok) {
          setReposError(data.error || 'Could not load GitHub repositories.');
          setGithubRepos([]);
          return;
        }
        setGithubRepos(data.repos || []);
      } catch {
        setReposError('Network error while loading GitHub repositories.');
      } finally {
        setLoadingRepos(false);
      }
    },
    [buildHeaders]
  );

  const loadWorkspaceFromDb = useCallback(
    async (tokenOverride?: string | null) => {
      const res = await fetch('/api/workspace', {
        credentials: 'include',
        headers: buildHeaders(undefined, tokenOverride),
      });
      if (!res.ok) return;

      const data = (await res.json()) as {
        user?: AuthUser;
        settings?: AgentSettings;
        latestProject?: {
          id: string;
          fullName: string;
          branch: string;
          targetUrl: string;
          analysis: CodebaseAnalysis;
        } | null;
        savedProjects?: SavedProjectSummary[];
        testCases?: TestCase[];
        runHistory?: ExecutionRun[];
      };

      if (data.user) {
        setUser(data.user);
        if (data.user.githubConnected) {
          void fetchGitHubRepos(tokenOverride);
        }
      }
      if (data.settings) setSettings(data.settings);
      if (data.savedProjects) setSavedProjects(data.savedProjects);
      if (data.testCases) setTestCases(data.testCases);
      if (data.runHistory) setRunHistory(data.runHistory);

      const urlMap: Record<string, string> = {};
      if (data.runHistory) {
        for (const run of data.runHistory) {
          const key = normalizeRepoKey(run.repoFullName);
          if (!urlMap[key] && run.targetUrl) {
            urlMap[key] = run.targetUrl;
          }
        }
      }
      if (data.savedProjects) {
        for (const proj of data.savedProjects) {
          const key = normalizeRepoKey(proj.fullName);
          if (proj.targetUrl) {
            urlMap[key] = proj.targetUrl;
          }
        }
      }
      setRepoTargetUrls((prev) => ({ ...urlMap, ...prev }));

      if (data.latestProject) {
        setCurrentProjectId(data.latestProject.id);
        setRepoUrl(`https://github.com/${data.latestProject.fullName}`);
        setBranch(data.latestProject.branch);
        setTargetUrl(
          data.latestProject.targetUrl || data.settings?.defaultTargetUrl || ''
        );
        setAnalysis(data.latestProject.analysis);
      } else if (data.settings?.defaultTargetUrl) {
        setTargetUrl(data.settings.defaultTargetUrl);
      }
    },
    [buildHeaders, fetchGitHubRepos]
  );

  // Check authentication and server configuration on initial mount
  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      try {
        const [meRes, statusRes] = await Promise.all([
          fetch('/api/auth/me', { credentials: 'include' }),
          fetch('/api/settings/status'),
        ]);

        if (!active) return;

        if (statusRes.ok) {
          const st = (await statusRes.json()) as ServerStatus;
          setServerStatus(st);
        }

        const meData = (await meRes.json()) as {
          databaseConfigured?: boolean;
          databaseError?: string;
          user?: AuthUser | null;
        };

        setDatabaseConfigured(meData.databaseConfigured !== false);
        setDatabaseError(meData.databaseError || null);

        if (meData.user) {
          setUser(meData.user);
          await loadWorkspaceFromDb(null);
        }
      } catch {
        if (active) {
          setDatabaseError('Unable to contact backend server.');
        }
      } finally {
        if (active) setAuthLoading(false);
      }
    };

    void bootstrap();
    return () => {
      active = false;
    };
  }, [loadWorkspaceFromDb]);

  const handleAuthenticated = async (token: string, authedUser: AuthUser) => {
    setAuthToken(token);
    setUser(authedUser);
    setDatabaseError(null);
    await loadWorkspaceFromDb(token);
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: buildHeaders(),
      });
    } catch {
      // Ignore logout network error
    }
    setAuthToken(null);
    setUser(null);
    setAnalysis(null);
    setTestCases([]);
    setRunHistory([]);
    setActiveRun(null);
    setGithubRepos([]);
    setSavedProjects([]);
    setCurrentProjectId(null);
    setSelectedSuiteRepo(null);
    setRepoTargetUrls({});
    setActiveTab('repository');
  };

  const handleGitHubConnected = async () => {
    const meRes = await fetch('/api/auth/me', {
      credentials: 'include',
      headers: buildHeaders(),
    });
    if (meRes.ok) {
      const data = (await meRes.json()) as { user?: AuthUser | null };
      if (data.user) {
        setUser(data.user);
        if (data.user.githubConnected) {
          await fetchGitHubRepos();
        }
      }
    }
  };

  const handleDisconnectGitHub = async () => {
    const res = await fetch('/api/auth/github/disconnect', {
      method: 'POST',
      credentials: 'include',
      headers: buildHeaders(),
    });
    if (res.ok) {
      const data = (await res.json()) as { user?: AuthUser };
      if (data.user) setUser(data.user);
      setGithubRepos([]);
      setReposError(null);
    }
  };

  const handleSaveSettings = async (
    next: AgentSettings,
    clearFlags?: { clearGithubPat?: boolean; clearBrowserbaseApiKey?: boolean }
  ) => {
    const res = await fetch('/api/workspace/settings', {
      method: 'PUT',
      credentials: 'include',
      headers: buildHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        githubToken: next.githubToken,
        clearGithubPat: clearFlags?.clearGithubPat,
        browserbaseApiKey: next.browserbaseApiKey,
        clearBrowserbaseApiKey: clearFlags?.clearBrowserbaseApiKey,
        browserbaseProjectId: next.browserbaseProjectId,
        defaultTargetUrl: next.defaultTargetUrl,
        viewportWidth: next.viewportWidth,
        viewportHeight: next.viewportHeight,
        stepTimeoutMs: next.stepTimeoutMs,
        captureStepScreenshots: next.captureStepScreenshots,
      }),
    });

    const data = (await res.json()) as { settings?: AgentSettings; error?: string };
    if (!res.ok || !data.settings) {
      throw new Error(data.error || 'Failed to save settings in PostgreSQL.');
    }

    setSettings(data.settings);
    if (!targetUrl && data.settings.defaultTargetUrl) {
      setTargetUrl(data.settings.defaultTargetUrl);
    }
  };

  const handleLoadSavedProject = async (projectId: string) => {
    setRepoError(null);
    try {
      const res = await fetch(`/api/workspace/projects/${encodeURIComponent(projectId)}`, {
        credentials: 'include',
        headers: buildHeaders(),
      });
      const data = (await res.json()) as {
        project?: {
          id: string;
          fullName: string;
          branch: string;
          targetUrl: string;
          analysis: CodebaseAnalysis;
        };
        error?: string;
      };
      if (!res.ok || !data.project) {
        setRepoError(data.error || 'Could not load saved project.');
        return;
      }
      setCurrentProjectId(data.project.id);
      setRepoUrl(`https://github.com/${data.project.fullName}`);
      setBranch(data.project.branch);
      setTargetUrl(data.project.targetUrl || targetUrl);
      setAnalysis(data.project.analysis);
    } catch {
      setRepoError('Network error loading saved project.');
    }
  };

  const handleAnalyzeRepository = async (override?: {
    repoUrl: string;
    branch?: string;
    targetUrl?: string;
  }) => {
    const effectiveRepo = override?.repoUrl ?? repoUrl;
    const effectiveBranch = override?.branch !== undefined ? override.branch : branch;
    const effectiveTarget = override?.targetUrl !== undefined ? override.targetUrl : targetUrl;

    setRepoError(null);
    setAnalyzing(true);

    try {
      const res = await fetch('/api/github/analyze', {
        method: 'POST',
        credentials: 'include',
        headers: buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          repoUrl: effectiveRepo,
          branch: effectiveBranch.trim() || undefined,
          targetUrl: effectiveTarget.trim() || undefined,
        }),
      });

      const data = (await res.json()) as {
        analysis?: CodebaseAnalysis;
        projectId?: string;
        targetUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.analysis) {
        setRepoError(data.error || 'Failed to analyze repository.');
        return;
      }

      setAnalysis(data.analysis);
      if (data.projectId) setCurrentProjectId(data.projectId);
      const resolvedUrl = data.targetUrl || effectiveTarget;
      if (data.targetUrl && !effectiveTarget) {
        setTargetUrl(data.targetUrl);
      }
      if (resolvedUrl) {
        const key = normalizeRepoKey(data.analysis.fullName);
        setRepoTargetUrls((prev) => ({ ...prev, [key]: resolvedUrl }));
      }

      setSavedProjects((prev) => {
        const summary: SavedProjectSummary = {
          id: data.projectId || `proj-${Date.now()}`,
          fullName: data.analysis!.fullName,
          branch: data.analysis!.branch,
          targetUrl: resolvedUrl,
          framework: data.analysis!.framework,
          analyzedAt: data.analysis!.analyzedAt,
        };
        return [summary, ...prev.filter((p) => p.fullName !== summary.fullName)].slice(0, 15);
      });
    } catch {
      setRepoError('Network error while contacting GitHub analyzer.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleGenerateTests = async (focusPrompt: string, count: number) => {
    if (!analysis) return;
    setRepoError(null);
    setGenerating(true);

    try {
      const res = await fetch('/api/tests/generate', {
        method: 'POST',
        credentials: 'include',
        headers: buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          analysis,
          projectId: currentProjectId || undefined,
          targetUrl: targetUrl || settings.defaultTargetUrl,
          focusPrompt,
          count,
          replaceExisting: true,
        }),
      });

      const data = (await res.json()) as { testCases?: TestCase[]; error?: string };
      if (!res.ok || !data.testCases) {
        setRepoError(data.error || 'Failed to generate Playwright test cases.');
        return;
      }

      const repoKey = normalizeRepoKey(analysis.fullName);
      const taggedNew = data.testCases.map((tc) => ({
        ...tc,
        repoFullName: tc.repoFullName || repoKey,
      }));
      setTestCases((prev) => [
        ...taggedNew,
        ...prev.filter((tc) => normalizeRepoKey(tc.repoFullName) !== repoKey),
      ]);
      const effectiveUrl = (targetUrl || settings.defaultTargetUrl).trim();
      if (effectiveUrl) {
        setRepoTargetUrls((prev) => ({ ...prev, [repoKey]: effectiveUrl }));
      }
      setSelectedSuiteRepo(repoKey);
      setActiveTab('suite');
    } catch {
      setRepoError('Network error while generating Playwright tests.');
    } finally {
      setGenerating(false);
    }
  };

  const handleToggleSelectTest = async (id: string) => {
    const target = testCases.find((t) => t.id === id);
    if (!target) return;
    const nextSelected = !target.selected;
    setTestCases((prev) =>
      prev.map((tc) => (tc.id === id ? { ...tc, selected: nextSelected } : tc))
    );
    await fetch(`/api/workspace/tests/${encodeURIComponent(id)}`, {
      method: 'PUT',
      credentials: 'include',
      headers: buildHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ selected: nextSelected }),
    }).catch(() => {});
  };

  const handleSelectAllForRepo = async (repoFullName: string, selected: boolean) => {
    const repoKey = normalizeRepoKey(repoFullName);
    setTestCases((prev) =>
      prev.map((tc) =>
        normalizeRepoKey(tc.repoFullName) === repoKey ? { ...tc, selected } : tc
      )
    );
    await fetch('/api/workspace/tests', {
      method: 'PATCH',
      credentials: 'include',
      headers: buildHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ selected, repoFullName: repoKey }),
    }).catch(() => {});
  };

  const handleUpdateTestCase = async (updated: TestCase) => {
    setTestCases((prev) => prev.map((tc) => (tc.id === updated.id ? updated : tc)));
    await fetch(`/api/workspace/tests/${encodeURIComponent(updated.id)}`, {
      method: 'PUT',
      credentials: 'include',
      headers: buildHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(updated),
    }).catch(() => {});
  };

  const handlePromptEditTestCase = async (
    testCase: TestCase,
    prompt: string,
    persist = true
  ): Promise<{ testCase: TestCase; changeSummary: string }> => {
    const repoKey = normalizeRepoKey(testCase.repoFullName || analysis?.fullName);
    const effectiveTargetUrl =
      repoTargetUrls[repoKey] || targetUrl || settings.defaultTargetUrl;
    const res = await fetch('/api/tests/edit', {
      method: 'POST',
      credentials: 'include',
      headers: buildHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        testCase,
        prompt,
        repoFullName: repoKey,
        targetUrl: effectiveTargetUrl,
        discoveredRoutes:
          analysis && normalizeRepoKey(analysis.fullName) === repoKey
            ? analysis.discoveredRoutes
            : [],
        persist,
      }),
    });

    const rawBody = await res.text();
    let data: {
      testCase?: TestCase;
      changeSummary?: string;
      error?: string;
    } = {};
    try {
      data = JSON.parse(rawBody) as typeof data;
    } catch {
      throw new Error(
        `Server returned an unexpected response (HTTP ${res.status}). Please retry in a moment.`
      );
    }

    if (!res.ok || !data.testCase) {
      throw new Error(data.error || `Failed to update test case with AI (HTTP ${res.status}).`);
    }

    if (persist) {
      setTestCases((prev) =>
        prev.map((tc) => (tc.id === data.testCase!.id ? data.testCase! : tc))
      );
    }

    return {
      testCase: data.testCase,
      changeSummary: data.changeSummary || 'Updated test case.',
    };
  };

  const handleAddTestCase = async (newTest: TestCase, repoFullName?: string) => {
    const repoKey = normalizeRepoKey(repoFullName || newTest.repoFullName || analysis?.fullName);
    const taggedTest: TestCase = { ...newTest, repoFullName: repoKey };
    setTestCases((prev) => [taggedTest, ...prev]);
    await fetch('/api/workspace/tests', {
      method: 'POST',
      credentials: 'include',
      headers: buildHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        testCase: taggedTest,
        repoFullName: repoKey,
      }),
    }).catch(() => {});
  };

  const handleDeleteTestCase = async (id: string) => {
    setTestCases((prev) => prev.filter((tc) => tc.id !== id));
    await fetch(`/api/workspace/tests/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: buildHeaders(),
    }).catch(() => {});
  };

  const handleDuplicateTestCase = async (id: string) => {
    const target = testCases.find((tc) => tc.id === id);
    if (!target) return;
    const repoKey = normalizeRepoKey(target.repoFullName);
    const copy: TestCase = {
      ...target,
      id: `tc-copy-${Date.now()}`,
      repoFullName: repoKey,
      title: `${target.title} (Copy)`,
      updatedAt: new Date().toISOString(),
    };
    await handleAddTestCase(copy, repoKey);
  };

  const handleStopExecution = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsExecuting(false);
    setExecStatusMsg('Execution cancelled by user.');
    setActiveRun((prev) =>
      prev && prev.status === 'running'
        ? { ...prev, status: 'failed', finishedAt: new Date().toISOString() }
        : prev
    );
  };

  const handleExecuteTests = async (
    testsToRun: TestCase[],
    repoContext?: { repoFullName?: string; targetUrl?: string }
  ) => {
    if (testsToRun.length === 0) return;

    const effectiveRepoFullName = normalizeRepoKey(
      repoContext?.repoFullName || testsToRun[0]?.repoFullName || analysis?.fullName
    );
    const effectiveTargetUrl = (
      repoContext?.targetUrl ??
      repoTargetUrls[effectiveRepoFullName] ??
      targetUrl ??
      settings.defaultTargetUrl
    ).trim();
    setActiveTab('execution');
    setExecError(null);

    if (!effectiveTargetUrl) {
      setExecError(
        `Enter a publicly accessible Target Application URL for ${effectiveRepoFullName} before starting cloud browser execution.`
      );
      return;
    }

    setRepoTargetUrls((prev) => ({
      ...prev,
      [effectiveRepoFullName]: effectiveTargetUrl,
    }));

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const runId = `run-${Date.now()}`;
    const initialRun: ExecutionRun = {
      id: runId,
      startedAt: new Date().toISOString(),
      targetUrl: effectiveTargetUrl,
      repoFullName: effectiveRepoFullName,
      status: 'running',
      totalTests: testsToRun.length,
      passedTests: 0,
      failedTests: 0,
      totalDurationMs: 0,
      results: testsToRun.map((tc) => ({
        testId: tc.id,
        title: tc.title,
        category: tc.category,
        status: 'pending',
        durationMs: 0,
        summary: 'Queued for Browserbase execution',
        steps: [],
      })),
    };

    let latestRunSnapshot: ExecutionRun = initialRun;
    setActiveRun(initialRun);
    setIsExecuting(true);
    setExecStatusMsg('Connecting to Browserbase...');

    const updateRun = (updater: (curr: ExecutionRun) => ExecutionRun) => {
      latestRunSnapshot = updater(latestRunSnapshot);
      setActiveRun(latestRunSnapshot);
    };

    try {
      const extraHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (settings.browserbaseApiKey) {
        extraHeaders['x-browserbase-api-key'] = settings.browserbaseApiKey;
      }
      if (settings.browserbaseProjectId) {
        extraHeaders['x-browserbase-project-id'] = settings.browserbaseProjectId;
      }

      const response = await fetch('/api/tests/execute', {
        method: 'POST',
        credentials: 'include',
        headers: buildHeaders(extraHeaders),
        signal: controller.signal,
        body: JSON.stringify({
          runId,
          repoFullName: effectiveRepoFullName,
          targetUrl: effectiveTargetUrl,
          tests: testsToRun,
          viewportWidth: settings.viewportWidth,
          viewportHeight: settings.viewportHeight,
          stepTimeoutMs: settings.stepTimeoutMs,
          captureStepScreenshots: settings.captureStepScreenshots,
        }),
      });

      if (!response.ok) {
        const errData = (await response.json().catch(() => ({}))) as { error?: string };
        const errMsg = errData.error || `Execution request failed (HTTP ${response.status}).`;
        setExecError(errMsg);
        updateRun((curr) => ({
          ...curr,
          status: 'failed',
          finishedAt: new Date().toISOString(),
        }));
        setIsExecuting(false);
        return;
      }

      if (!response.body) {
        throw new Error('No response stream received from execution server.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      const processBlock = (rawBlock: string) => {
        const lines = rawBlock.split('\n');
        let eventName = '';
        const dataLines: string[] = [];
        for (const line of lines) {
          if (line.startsWith('event:')) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trim());
          }
        }
        if (!eventName || dataLines.length === 0) return;

        let payload: Record<string, unknown>;
        try {
          payload = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
        } catch {
          return;
        }

        if (eventName === 'status') {
          setExecStatusMsg(String(payload.message || ''));
        } else if (eventName === 'session_created') {
          updateRun((curr) => ({
            ...curr,
            browserbaseSessionId: String(payload.sessionId || ''),
            liveViewUrl: payload.liveViewUrl ? String(payload.liveViewUrl) : undefined,
            replayUrl: payload.replayUrl ? String(payload.replayUrl) : undefined,
          }));
        } else if (eventName === 'test_start') {
          const tId = String(payload.testId || '');
          setExecStatusMsg(`Running "${String(payload.title || '')}" in cloud browser...`);
          updateRun((curr) => ({
            ...curr,
            results: curr.results.map((r) =>
              r.testId === tId
                ? { ...r, status: 'running', summary: 'Executing Playwright steps...' }
                : r
            ),
          }));
        } else if (eventName === 'step_log') {
          const tId = String(payload.testId || '');
          const stepLog: StepExecutionLog = {
            stepIndex: Number(payload.stepIndex ?? 0),
            action: String(payload.action || ''),
            description: String(payload.description || ''),
            status: (payload.status as StepExecutionLog['status']) || 'running',
            durationMs: Number(payload.durationMs ?? 0),
            detail: payload.detail ? String(payload.detail) : undefined,
            screenshot: payload.screenshot ? String(payload.screenshot) : undefined,
            timestamp: String(payload.timestamp || new Date().toISOString()),
          };

          updateRun((curr) => ({
            ...curr,
            results: curr.results.map((r) => {
              if (r.testId !== tId) return r;
              const existingIdx = r.steps.findIndex((s) => s.stepIndex === stepLog.stepIndex);
              const nextSteps =
                existingIdx >= 0
                  ? r.steps.map((s, idx) => (idx === existingIdx ? stepLog : s))
                  : [...r.steps, stepLog];
              return { ...r, steps: nextSteps };
            }),
          }));
        } else if (eventName === 'test_complete') {
          const tId = String(payload.testId || '');
          const status = payload.status === 'passed' ? 'passed' : 'failed';
          updateRun((curr) => {
            const nextResults = curr.results.map((r) =>
              r.testId === tId
                ? {
                    ...r,
                    status: status as 'passed' | 'failed',
                    durationMs: Number(payload.durationMs ?? 0),
                    summary: String(payload.summary || ''),
                    error: payload.error ? String(payload.error) : undefined,
                    finalScreenshot: payload.finalScreenshot
                      ? String(payload.finalScreenshot)
                      : undefined,
                  }
                : r
            );
            return {
              ...curr,
              passedTests: nextResults.filter((r) => r.status === 'passed').length,
              failedTests: nextResults.filter((r) => r.status === 'failed').length,
              results: nextResults,
            };
          });
        } else if (eventName === 'run_complete') {
          updateRun((curr) => ({
            ...curr,
            status: 'completed',
            finishedAt: new Date().toISOString(),
            passedTests: Number(payload.passedTests ?? curr.passedTests),
            failedTests: Number(payload.failedTests ?? curr.failedTests),
            totalDurationMs: Number(payload.totalDurationMs ?? 0),
            recordingAvailable: true,
          }));
          setRunHistory((prev) => [
            latestRunSnapshot,
            ...prev.filter((r) => r.id !== latestRunSnapshot.id),
          ]);
        } else if (eventName === 'run_error') {
          const errMsg = String(payload.error || 'Cloud browser execution failed.');
          setExecError(errMsg);
          updateRun((curr) => ({
            ...curr,
            status: 'failed',
            finishedAt: new Date().toISOString(),
          }));
          setRunHistory((prev) => [
            latestRunSnapshot,
            ...prev.filter((r) => r.id !== latestRunSnapshot.id),
          ]);
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';
        for (const block of parts) {
          if (block.trim()) processBlock(block);
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setExecError(
          err instanceof Error ? err.message : 'Connection interrupted during cloud execution.'
        );
        updateRun((curr) => ({
          ...curr,
          status: 'failed',
          finishedAt: new Date().toISOString(),
        }));
      }
    } finally {
      abortControllerRef.current = null;
      setIsExecuting(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-canvas flex flex-col items-center justify-center gap-4">
        <BrandLogo size="lg" />
        <div className="flex items-center gap-2 text-xs text-muted">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
          <span>Loading workspace...</span>
        </div>
      </div>
    );
  }

  const handleRetryConnection = async () => {
    try {
      const [meRes, statusRes] = await Promise.all([
        fetch('/api/auth/me', { credentials: 'include' }),
        fetch('/api/settings/status'),
      ]);
      if (statusRes.ok) {
        const st = (await statusRes.json()) as ServerStatus;
        setServerStatus(st);
      }
      const meData = (await meRes.json()) as {
        databaseConfigured?: boolean;
        databaseError?: string;
        user?: AuthUser | null;
      };
      setDatabaseConfigured(meData.databaseConfigured !== false);
      setDatabaseError(meData.databaseError || null);
      if (meData.user) {
        setUser(meData.user);
        await loadWorkspaceFromDb(null);
      }
    } catch {
      setDatabaseError('Unable to contact backend server.');
    }
  };

  if (!user) {
    return (
      <AuthScreen
        databaseConfigured={databaseConfigured}
        databaseError={databaseError}
        onAuthenticated={handleAuthenticated}
        onRetryConnection={handleRetryConnection}
      />
    );
  }

  const activeRepoContextKey =
    activeTab === 'suite'
      ? selectedSuiteRepo
      : analysis?.fullName
        ? normalizeRepoKey(analysis.fullName)
        : selectedSuiteRepo;

  const headerSelectedTests = activeRepoContextKey
    ? testCases.filter(
        (t) =>
          normalizeRepoKey(t.repoFullName) === normalizeRepoKey(activeRepoContextKey) &&
          t.selected
      )
    : [];

  const totalSelectedCount = testCases.filter((t) => t.selected).length;

  const browserbaseConfigured = Boolean(
    ((settings.browserbaseApiKey || settings.hasSavedBrowserbaseKey) &&
      settings.browserbaseProjectId) ||
      serverStatus?.serverBrowserbaseConfigured
  );

  const breadcrumbLabels: Record<WorkspaceTab, string> = {
    repository: 'Codebase Analysis',
    suite: selectedSuiteRepo ? `Test Suite / ${selectedSuiteRepo}` : 'Test Suite',
    execution: 'Cloud Execution',
    history: 'Run History',
    settings: 'API Keys & Settings',
  };

  const handleSelectSidebarTab = (tab: WorkspaceTab) => {
    if (tab === 'suite') {
      setSelectedSuiteRepo(null);
    }
    setActiveTab(tab);
  };

  const handleRepoTargetUrlChange = (repoFullName: string, url: string) => {
    const key = normalizeRepoKey(repoFullName);
    setRepoTargetUrls((prev) => ({ ...prev, [key]: url }));
    if (analysis && normalizeRepoKey(analysis.fullName) === key) {
      setTargetUrl(url);
    }
  };

  return (
    <div className="min-h-screen flex bg-canvas text-ink">
      <SidebarNav
        user={user}
        activeTab={activeTab}
        onSelectTab={handleSelectSidebarTab}
        analysis={analysis}
        testCount={testCases.length}
        selectedCount={totalSelectedCount}
        isExecuting={isExecuting}
        historyCount={runHistory.length}
        browserbaseConfigured={browserbaseConfigured}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onLogout={() => void handleLogout()}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Cream 64px top nav, breadcrumb on left, primary coral CTA on right */}
        <header className="h-16 bg-canvas/95 backdrop-blur-xs border-b border-hairline px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-1.5 text-muted hover:text-ink hover:bg-surface-soft rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-muted whitespace-nowrap">Workspace</span>
              <span className="text-hairline" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-ink truncate">
                {breadcrumbLabels[activeTab]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggle variant="icon" />
            {activeRepoContextKey &&
              headerSelectedTests.length > 0 &&
              activeTab !== 'execution' && (
                <button
                  type="button"
                  disabled={isExecuting}
                  onClick={() =>
                    void handleExecuteTests(headerSelectedTests, {
                      repoFullName: activeRepoContextKey,
                      targetUrl:
                        repoTargetUrls[normalizeRepoKey(activeRepoContextKey)] ||
                        targetUrl ||
                        settings.defaultTargetUrl,
                    })
                  }
                  className="inline-flex items-center gap-2 px-4 h-9 text-xs font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active disabled:bg-primary-disabled disabled:text-muted transition-colors whitespace-nowrap shrink-0"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span className="tabular-nums">
                    Run Selected ({headerSelectedTests.length})
                  </span>
                </button>
              )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-8 lg:p-10 overflow-y-auto">
          {activeTab === 'repository' && (
            <RepositoryView
              user={user}
              authToken={authToken}
              githubOAuthConfigured={Boolean(serverStatus?.githubOAuthConfigured)}
              githubCallbackUrl={serverStatus?.githubCallbackUrl || '/auth/callback'}
              githubRepos={githubRepos}
              loadingRepos={loadingRepos}
              reposError={reposError}
              savedProjects={savedProjects}
              repoUrl={repoUrl}
              branch={branch}
              targetUrl={targetUrl}
              analysis={analysis}
              analyzing={analyzing}
              generating={generating}
              error={repoError}
              onRepoUrlChange={setRepoUrl}
              onBranchChange={setBranch}
              onTargetUrlChange={setTargetUrl}
              onAnalyze={handleAnalyzeRepository}
              onGenerateTests={handleGenerateTests}
              onGitHubConnected={handleGitHubConnected}
              onDisconnectGitHub={handleDisconnectGitHub}
              onRefreshRepos={() => fetchGitHubRepos()}
              onLoadSavedProject={handleLoadSavedProject}
              onOpenSettings={() => setActiveTab('settings')}
            />
          )}

          {activeTab === 'suite' && (
            <TestSuiteView
              selectedRepo={selectedSuiteRepo}
              onSelectRepo={setSelectedSuiteRepo}
              savedProjects={savedProjects}
              runHistory={runHistory}
              testCases={testCases}
              repoTargetUrls={repoTargetUrls}
              defaultTargetUrl={settings.defaultTargetUrl}
              isExecuting={isExecuting}
              browserbaseConfigured={browserbaseConfigured}
              onRepoTargetUrlChange={handleRepoTargetUrlChange}
              onToggleSelect={(id) => void handleToggleSelectTest(id)}
              onSelectAllForRepo={(repoName, sel) =>
                void handleSelectAllForRepo(repoName, sel)
              }
              onUpdateTestCase={(updated) => void handleUpdateTestCase(updated)}
              onPromptEditTestCase={handlePromptEditTestCase}
              onAddTestCase={(newTest, repoName) =>
                void handleAddTestCase(newTest, repoName)
              }
              onDeleteTestCase={(id) => void handleDeleteTestCase(id)}
              onDuplicateTestCase={(id) => void handleDuplicateTestCase(id)}
              onExecuteTests={(tests, repoCtx) => void handleExecuteTests(tests, repoCtx)}
              onInspectRun={(run) => {
                setActiveRun(run);
                setExecError(null);
                setActiveTab('execution');
              }}
              onOpenProjectInAnalyzer={(projectId) => {
                void handleLoadSavedProject(projectId);
                setActiveTab('repository');
              }}
              onGoToRepository={() => setActiveTab('repository')}
              onOpenSettings={() => setActiveTab('settings')}
            />
          )}

          {activeTab === 'execution' && (
            <ExecutionView
              authToken={authToken}
              run={activeRun}
              testCases={testCases}
              statusMessage={execStatusMsg}
              runError={execError}
              isExecuting={isExecuting}
              browserbaseApiKey={settings.browserbaseApiKey}
              onStopExecution={handleStopExecution}
              onGoToSuite={() => setActiveTab('suite')}
              onOpenRepoInSuite={(repoName) => {
                setSelectedSuiteRepo(normalizeRepoKey(repoName));
                setActiveTab('suite');
              }}
              onFixTestCaseWithAi={(tc, prompt) =>
                handlePromptEditTestCase(tc, prompt, true)
              }
              onRerunTestCase={(tc, repoCtx) =>
                void handleExecuteTests([tc], repoCtx)
              }
              onOpenSettings={() => setActiveTab('settings')}
            />
          )}

          {activeTab === 'history' && (
            <HistoryView
              runs={runHistory}
              onInspectRun={(run) => {
                setActiveRun(run);
                setExecError(null);
                setActiveTab('execution');
              }}
              onDeleteRun={(runId) => {
                setRunHistory((prev) => prev.filter((r) => r.id !== runId));
                void fetch(`/api/workspace/runs/${encodeURIComponent(runId)}`, {
                  method: 'DELETE',
                  credentials: 'include',
                  headers: buildHeaders(),
                }).catch(() => {});
              }}
              onClearHistory={() => {
                setRunHistory([]);
                void fetch('/api/workspace/runs', {
                  method: 'DELETE',
                  credentials: 'include',
                  headers: buildHeaders(),
                }).catch(() => {});
              }}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              user={user}
              authToken={authToken}
              settings={settings}
              serverStatus={serverStatus}
              onSaveSettings={handleSaveSettings}
              onGitHubConnected={handleGitHubConnected}
              onDisconnectGitHub={handleDisconnectGitHub}
            />
          )}
        </main>
      </div>
    </div>
  );
}
