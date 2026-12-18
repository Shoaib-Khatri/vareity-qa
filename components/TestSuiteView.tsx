'use client';

import React, { useMemo, useState } from 'react';
import {
  Play,
  Pencil,
  Copy,
  Trash2,
  Plus,
  Download,
  ChevronDown,
  ChevronRight,
  Search,
  Globe,
  FolderGit2,
  AlertCircle,
  Sparkles,
  Loader2,
  RotateCcw,
  CheckCircle2,
  XCircle,
  X,
  ArrowLeft,
  Clock,
  Eye,
} from 'lucide-react';
import { exportTestSuiteToSpec, stepsToPlaywrightScript } from '@/lib/playwright-script';
import type {
  ExecutionRun,
  SavedProjectSummary,
  TestCase,
  TestPriority,
} from '@/lib/types';
import TestCaseEditorModal from './TestCaseEditorModal';
import GitHubIcon from './GitHubIcon';

export const CUSTOM_SUITE_REPO = 'Custom Suite';

export function normalizeRepoKey(repoFullName?: string | null): string {
  const trimmed = (repoFullName || '').trim();
  return trimmed || CUSTOM_SUITE_REPO;
}

interface RepoSuiteGroup {
  repoFullName: string;
  project?: SavedProjectSummary;
  tests: TestCase[];
  selectedCount: number;
  criticalCount: number;
  highCount: number;
  runs: ExecutionRun[];
  latestRun?: ExecutionRun;
  targetUrl: string;
  lastActivityMs: number;
}

interface TestSuiteViewProps {
  selectedRepo: string | null;
  onSelectRepo: (repoFullName: string | null) => void;
  savedProjects: SavedProjectSummary[];
  runHistory: ExecutionRun[];
  testCases: TestCase[];
  repoTargetUrls: Record<string, string>;
  defaultTargetUrl: string;
  isExecuting: boolean;
  browserbaseConfigured: boolean;
  onRepoTargetUrlChange: (repoFullName: string, url: string) => void;
  onToggleSelect: (id: string) => void;
  onSelectAllForRepo: (repoFullName: string, selected: boolean) => void;
  onUpdateTestCase: (updated: TestCase) => void;
  onPromptEditTestCase: (
    testCase: TestCase,
    prompt: string,
    persist?: boolean
  ) => Promise<{ testCase: TestCase; changeSummary: string }>;
  onAddTestCase: (newTest: TestCase, repoFullName: string) => void;
  onDeleteTestCase: (id: string) => void;
  onDuplicateTestCase: (id: string) => void;
  onExecuteTests: (
    testsToRun: TestCase[],
    repoContext: { repoFullName: string; targetUrl: string }
  ) => void;
  onInspectRun: (run: ExecutionRun) => void;
  onOpenProjectInAnalyzer: (projectId: string) => void;
  onGoToRepository: () => void;
  onOpenSettings: () => void;
}

export default function TestSuiteView({
  selectedRepo,
  onSelectRepo,
  savedProjects,
  runHistory,
  testCases,
  repoTargetUrls,
  defaultTargetUrl,
  isExecuting,
  browserbaseConfigured,
  onRepoTargetUrlChange,
  onToggleSelect,
  onSelectAllForRepo,
  onUpdateTestCase,
  onPromptEditTestCase,
  onAddTestCase,
  onDeleteTestCase,
  onDuplicateTestCase,
  onExecuteTests,
  onInspectRun,
  onOpenProjectInAnalyzer,
  onGoToRepository,
  onOpenSettings,
}: TestSuiteViewProps) {
  const [repoSearch, setRepoSearch] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'All' | TestPriority>('All');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingTest, setEditingTest] = useState<TestCase | null>(null);

  // Inline AI prompt-edit state per targeted test case
  const [aiTargetId, setAiTargetId] = useState<string | null>(null);
  const [aiPromptText, setAiPromptText] = useState('');
  const [aiEditingId, setAiEditingId] = useState<string | null>(null);
  const [aiError, setAiError] = useState<{ testId: string; message: string } | null>(null);
  const [lastAiEdit, setLastAiEdit] = useState<{
    testId: string;
    summary: string;
    previous: TestCase;
  } | null>(null);

  // Build repository-wise groups combining test cases, analyzed projects, and execution runs
  const repoGroups: RepoSuiteGroup[] = useMemo(() => {
    const map = new Map<
      string,
      {
        project?: SavedProjectSummary;
        tests: TestCase[];
        runs: ExecutionRun[];
      }
    >();

    const ensure = (key: string) => {
      let entry = map.get(key);
      if (!entry) {
        entry = { tests: [], runs: [] };
        map.set(key, entry);
      }
      return entry;
    };

    for (const proj of savedProjects) {
      const key = normalizeRepoKey(proj.fullName);
      const entry = ensure(key);
      if (!entry.project) {
        entry.project = proj;
      }
    }

    for (const tc of testCases) {
      const key = normalizeRepoKey(tc.repoFullName);
      ensure(key).tests.push(tc);
    }

    for (const run of runHistory) {
      const key = normalizeRepoKey(run.repoFullName);
      ensure(key).runs.push(run);
    }

    if (selectedRepo) {
      ensure(normalizeRepoKey(selectedRepo));
    }

    const list: RepoSuiteGroup[] = [];
    for (const [repoFullName, entry] of map.entries()) {
      const sortedRuns = [...entry.runs].sort(
        (a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
      );
      const latestRun = sortedRuns[0];
      const latestTestMs = entry.tests.reduce(
        (max, tc) => Math.max(max, new Date(tc.updatedAt).getTime() || 0),
        0
      );
      const latestRunMs = latestRun ? new Date(latestRun.startedAt).getTime() || 0 : 0;
      const analyzedMs = entry.project ? new Date(entry.project.analyzedAt).getTime() || 0 : 0;

      const resolvedUrl =
        repoTargetUrls[repoFullName] !== undefined
          ? repoTargetUrls[repoFullName]
          : entry.project?.targetUrl || latestRun?.targetUrl || defaultTargetUrl;

      list.push({
        repoFullName,
        project: entry.project,
        tests: entry.tests,
        selectedCount: entry.tests.filter((t) => t.selected).length,
        criticalCount: entry.tests.filter((t) => t.priority === 'Critical').length,
        highCount: entry.tests.filter((t) => t.priority === 'High').length,
        runs: sortedRuns,
        latestRun,
        targetUrl: resolvedUrl,
        lastActivityMs: Math.max(latestRunMs, latestTestMs, analyzedMs),
      });
    }

    return list.sort((a, b) => {
      if (a.tests.length > 0 && b.tests.length === 0) return -1;
      if (b.tests.length > 0 && a.tests.length === 0) return 1;
      return b.lastActivityMs - a.lastActivityMs;
    });
  }, [savedProjects, testCases, runHistory, repoTargetUrls, defaultTargetUrl, selectedRepo]);

  const activeGroup = useMemo(() => {
    if (!selectedRepo) return null;
    const normalized = normalizeRepoKey(selectedRepo);
    return repoGroups.find((g) => g.repoFullName === normalized) || null;
  }, [selectedRepo, repoGroups]);

  const openRepository = (repoFullName: string) => {
    setSearchQuery('');
    setPriorityFilter('All');
    setAiTargetId(null);
    setAiError(null);
    setLastAiEdit(null);
    const group = repoGroups.find((g) => g.repoFullName === repoFullName);
    setExpandedId(group?.tests[0]?.id || null);
    onSelectRepo(repoFullName);
  };

  const openInlineAiPrompt = (tc: TestCase) => {
    setExpandedId(tc.id);
    if (aiTargetId === tc.id) {
      setAiTargetId(null);
      setAiError(null);
    } else {
      setAiTargetId(tc.id);
      setAiPromptText('');
      setAiError(null);
    }
  };

  const handleInlineAiSubmit = async (e: React.FormEvent, tc: TestCase) => {
    e.preventDefault();
    const prompt = aiPromptText.trim();
    if (!prompt || aiEditingId) return;

    setAiEditingId(tc.id);
    setAiError(null);
    const previousSnapshot: TestCase = {
      ...tc,
      steps: tc.steps.map((s) => ({ ...s })),
      sourceFiles: [...tc.sourceFiles],
    };

    try {
      const result = await onPromptEditTestCase(tc, prompt, true);
      setLastAiEdit({
        testId: tc.id,
        summary: result.changeSummary,
        previous: previousSnapshot,
      });
      setAiPromptText('');
      setExpandedId(tc.id);
    } catch (err) {
      setAiError({
        testId: tc.id,
        message: err instanceof Error ? err.message : 'Unable to apply AI edit.',
      });
    } finally {
      setAiEditingId(null);
    }
  };

  const handleUndoAiEdit = (testId: string) => {
    if (!lastAiEdit || lastAiEdit.testId !== testId) return;
    onUpdateTestCase(lastAiEdit.previous);
    setLastAiEdit(null);
  };

  const handleCreateCustomForRepo = (targetRepoName: string) => {
    const cleanRepo = normalizeRepoKey(targetRepoName);
    const steps = [
      {
        id: `step-${Date.now()}-1`,
        action: 'goto' as const,
        value: '/',
        description: 'Open application home page',
      },
      {
        id: `step-${Date.now()}-2`,
        action: 'assertVisible' as const,
        selector: 'body',
        description: 'Verify page renders without errors',
      },
    ];
    const draft: TestCase = {
      id: `tc-custom-${Date.now()}`,
      repoFullName: cleanRepo,
      title: 'Custom Playwright Verification',
      category: 'Functional',
      priority: 'High',
      description: 'Verifies primary landing route availability and core UI rendering.',
      targetPath: '/',
      sourceFiles: [],
      steps,
      playwrightScript: stepsToPlaywrightScript({
        title: 'Custom Playwright Verification',
        targetPath: '/',
        steps,
      }),
      selected: true,
      updatedAt: new Date().toISOString(),
    };
    onAddTestCase(draft, cleanRepo);
    onSelectRepo(cleanRepo);
    setExpandedId(draft.id);
    setEditingTest(draft);
  };

  // =========================================================================
  // LEVEL 1: REPOSITORY DIRECTORY VIEW
  // =========================================================================
  if (!activeGroup) {
    if (repoGroups.length === 0) {
      return (
        <div className="max-w-4xl mx-auto">
          <div className="bg-surface-card border border-hairline rounded-xl p-12 text-center space-y-4">
            <div className="mx-auto w-11 h-11 rounded-xl bg-canvas border border-hairline flex items-center justify-center text-primary">
              <FolderGit2 className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-2xl font-medium tracking-[-0.02em] text-ink">
                No tested repositories yet
              </h2>
              <p className="text-sm text-body max-w-md mx-auto leading-relaxed">
                Analyze a GitHub repository to generate Playwright test cases automatically, or create a custom test suite from scratch.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={onGoToRepository}
                className="px-5 h-10 text-sm font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active transition-colors whitespace-nowrap"
              >
                Analyze Repository
              </button>
              <button
                type="button"
                onClick={() => handleCreateCustomForRepo(CUSTOM_SUITE_REPO)}
                className="inline-flex items-center gap-1.5 px-5 h-10 text-sm font-medium text-ink bg-canvas border border-hairline rounded-lg hover:bg-surface-soft transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Create Custom Test</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    const q = repoSearch.trim().toLowerCase();
    const visibleRepos = repoGroups.filter((g) => {
      if (!q) return true;
      return (
        g.repoFullName.toLowerCase().includes(q) ||
        (g.project?.framework || '').toLowerCase().includes(q) ||
        g.targetUrl.toLowerCase().includes(q)
      );
    });

    return (
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Directory Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="font-display text-3xl font-medium tracking-[-0.02em] text-ink">
              Repository Test Suites
            </h1>
            <p className="text-sm text-body max-w-2xl leading-relaxed">
              Select a tested repository to inspect its target URL, review or AI-edit Playwright test cases, and run cloud browser tests.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleCreateCustomForRepo(CUSTOM_SUITE_REPO)}
              className="inline-flex items-center gap-1.5 px-3.5 h-9 text-xs font-medium text-ink bg-surface-soft border border-hairline rounded-lg hover:bg-surface-card transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Custom Test</span>
            </button>
            <button
              type="button"
              onClick={onGoToRepository}
              className="inline-flex items-center gap-1.5 px-4 h-9 text-xs font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active transition-colors whitespace-nowrap"
            >
              <FolderGit2 className="w-3.5 h-3.5" />
              <span>Analyze Repository</span>
            </button>
          </div>
        </div>

        {/* Repository List Container */}
        <section className="bg-surface-soft border border-hairline rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-hairline flex flex-wrap items-center justify-between gap-3 bg-surface-card/50">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-3.5 h-3.5 text-muted-soft absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={repoSearch}
                onChange={(e) => setRepoSearch(e.target.value)}
                placeholder="Search tested repositories by name, framework, or URL..."
                className="w-full h-9 pl-8 pr-3 text-xs bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
              />
            </div>

            <div className="flex items-center gap-2 text-xs text-muted font-mono tabular-nums">
              <span>
                {repoGroups.length} {repoGroups.length === 1 ? 'repository' : 'repositories'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {testCases.length} total {testCases.length === 1 ? 'test' : 'tests'}
              </span>
            </div>
          </div>

          {visibleRepos.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted bg-canvas">
              No tested repositories match your search.
            </div>
          ) : (
            <div className="divide-y divide-hairline bg-canvas">
              {visibleRepos.map((group) => {
                const isCustom = group.repoFullName === CUSTOM_SUITE_REPO;
                const lastPassed =
                  group.latestRun &&
                  group.latestRun.status === 'completed' &&
                  group.latestRun.failedTests === 0;

                return (
                  <button
                    key={group.repoFullName}
                    type="button"
                    onClick={() => openRepository(group.repoFullName)}
                    className="w-full px-6 py-5 text-left hover:bg-surface-soft/80 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 group focus-visible:outline-none focus-visible:bg-surface-soft"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-surface-card border border-hairline flex items-center justify-center text-ink shrink-0 mt-0.5">
                        {isCustom ? (
                          <FolderGit2 className="w-4 h-4 text-primary" />
                        ) : (
                          <GitHubIcon className="w-5 h-5" />
                        )}
                      </div>

                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="font-mono text-sm font-medium text-ink group-hover:text-primary transition-colors truncate">
                            {group.repoFullName}
                          </span>
                          {group.project && (
                            <span className="text-xs text-muted font-mono">
                              {group.project.branch} · {group.project.framework}
                            </span>
                          )}
                        </div>

                        {group.targetUrl && (
                          <p className="text-xs font-mono text-muted truncate flex items-center gap-1.5">
                            <Globe className="w-3 h-3 text-muted-soft shrink-0" />
                            <span className="truncate">{group.targetUrl}</span>
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted">
                          <span className="font-mono tabular-nums text-body-strong">
                            {group.tests.length} {group.tests.length === 1 ? 'test case' : 'test cases'}
                          </span>
                          {group.tests.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                {group.selectedCount} selected
                              </span>
                            </>
                          )}
                          {group.criticalCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-error-text font-medium tabular-nums">
                                {group.criticalCount} Critical
                              </span>
                            </>
                          )}
                          {group.highCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-warning-text font-medium tabular-nums">
                                {group.highCount} High
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          {group.latestRun ? (
                            <span
                              className={`inline-flex items-center gap-1 font-medium tabular-nums ${
                                lastPassed ? 'text-success-text' : 'text-error-text'
                              }`}
                            >
                              {lastPassed ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-success-icon" />
                              ) : (
                                <XCircle className="w-3.5 h-3.5 text-error" />
                              )}
                              <span>
                                Last run: {group.latestRun.passedTests}/{group.latestRun.totalTests}{' '}
                                passed ({new Date(group.latestRun.startedAt).toLocaleDateString()})
                              </span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-muted-soft">
                              <Clock className="w-3 h-3" />
                              <span>Not run yet</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 text-xs font-medium text-muted group-hover:text-primary transition-colors shrink-0 self-end sm:self-center">
                      <span>Open Suite</span>
                      <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  }

  // =========================================================================
  // LEVEL 2: SELECTED REPOSITORY TEST SUITE DETAIL VIEW
  // =========================================================================
  const repoTests = activeGroup.tests;
  const repoTargetUrl = activeGroup.targetUrl;
  const selectedTests = repoTests.filter((t) => t.selected);
  const allSelected = repoTests.length > 0 && selectedTests.length === repoTests.length;

  const filteredTests = repoTests.filter((tc) => {
    const matchesPriority = priorityFilter === 'All' || tc.priority === priorityFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      tc.title.toLowerCase().includes(q) ||
      tc.description.toLowerCase().includes(q) ||
      tc.category.toLowerCase().includes(q) ||
      tc.targetPath.toLowerCase().includes(q);
    return matchesPriority && matchesSearch;
  });

  const handleExportSpec = () => {
    const testsToExport = selectedTests.length > 0 ? selectedTests : repoTests;
    if (testsToExport.length === 0) return;
    const content = exportTestSuiteToSpec(
      activeGroup.repoFullName,
      repoTargetUrl,
      testsToExport
    );
    const blob = new Blob([content], { type: 'text/typescript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeGroup.repoFullName.replace(/[^a-zA-Z0-9_-]/g, '-')}.spec.ts`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Back to Repositories Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2 min-w-0">
          <button
            type="button"
            onClick={() => onSelectRepo(null)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-primary transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>All Repositories ({repoGroups.length})</span>
          </button>

          <div className="space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              {activeGroup.repoFullName !== CUSTOM_SUITE_REPO && (
                <GitHubIcon className="w-5 h-5 text-ink shrink-0" />
              )}
              <h1 className="font-display text-2xl sm:text-3xl font-medium tracking-[-0.02em] text-ink truncate">
                {activeGroup.repoFullName}
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted font-mono tabular-nums">
              {activeGroup.project && (
                <>
                  <span>{activeGroup.project.branch}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeGroup.project.framework}</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>
                {repoTests.length} {repoTests.length === 1 ? 'test case' : 'test cases'}
              </span>
              {activeGroup.runs.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {activeGroup.runs.length}{' '}
                    {activeGroup.runs.length === 1 ? 'past run' : 'past runs'}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeGroup.latestRun && (
            <button
              type="button"
              onClick={() => onInspectRun(activeGroup.latestRun!)}
              className="inline-flex items-center gap-1.5 px-3.5 h-9 text-xs font-medium text-body-strong bg-surface-soft border border-hairline rounded-lg hover:bg-surface-card transition-colors whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5 text-primary" />
              <span>
                Last Run ({activeGroup.latestRun.passedTests}/{activeGroup.latestRun.totalTests})
              </span>
            </button>
          )}
          {activeGroup.project && (
            <button
              type="button"
              onClick={() => onOpenProjectInAnalyzer(activeGroup.project!.id)}
              className="inline-flex items-center gap-1.5 px-3.5 h-9 text-xs font-medium text-body-strong bg-surface-soft border border-hairline rounded-lg hover:bg-surface-card transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-primary" />
              <span>Regenerate Tests</span>
            </button>
          )}
        </div>
      </div>

      {/* Target Application URL & Run Actions (Repository Scoped) */}
      <section className="bg-surface-card border border-hairline rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="flex-1 space-y-1.5">
            <label
              htmlFor="suite-target-url"
              className="block text-xs font-medium text-body-strong"
            >
              Target Application URL for {activeGroup.repoFullName}
            </label>
            <div className="relative">
              <Globe className="w-4 h-4 text-muted-soft absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="suite-target-url"
                type="url"
                value={repoTargetUrl}
                onChange={(e) =>
                  onRepoTargetUrlChange(activeGroup.repoFullName, e.target.value)
                }
                placeholder="https://staging.your-app.com"
                className="w-full h-10 pl-9 pr-3.5 text-sm bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={isExecuting || selectedTests.length === 0}
              onClick={() =>
                onExecuteTests(selectedTests, {
                  repoFullName: activeGroup.repoFullName,
                  targetUrl: repoTargetUrl,
                })
              }
              className="inline-flex items-center gap-2 px-5 h-10 text-sm font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active disabled:bg-primary-disabled disabled:text-muted disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              <Play className="w-4 h-4" />
              <span className="tabular-nums">
                Run Selected ({selectedTests.length})
              </span>
            </button>

            <button
              type="button"
              disabled={isExecuting || repoTests.length === 0}
              onClick={() =>
                onExecuteTests(repoTests, {
                  repoFullName: activeGroup.repoFullName,
                  targetUrl: repoTargetUrl,
                })
              }
              className="inline-flex items-center gap-2 px-5 h-10 text-sm font-medium text-ink bg-canvas border border-hairline rounded-lg hover:bg-surface-soft disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              <span className="tabular-nums">Run All ({repoTests.length})</span>
            </button>
          </div>
        </div>

        {!browserbaseConfigured && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 text-xs text-body-strong bg-canvas border border-accent-amber/50 rounded-lg">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-warning-text shrink-0" />
              <span>
                Add your Browserbase API Key and Project ID in Settings to execute these Playwright scripts in real cloud browsers.
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="font-medium text-primary underline hover:text-primary-active whitespace-nowrap self-start sm:self-center"
            >
              Configure Browserbase
            </button>
          </div>
        )}
      </section>

      {/* Empty Tests for This Specific Repository */}
      {repoTests.length === 0 ? (
        <section className="bg-surface-soft border border-hairline rounded-xl p-10 text-center space-y-4">
          <div className="space-y-1.5">
            <h2 className="font-display text-2xl font-medium tracking-[-0.02em] text-ink">
              No saved test cases for {activeGroup.repoFullName}
            </h2>
            <p className="text-sm text-body max-w-md mx-auto leading-relaxed">
              Generate Playwright tests from this repository&apos;s analyzed codebase or add a custom test case directly.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {activeGroup.project ? (
              <button
                type="button"
                onClick={() => onOpenProjectInAnalyzer(activeGroup.project!.id)}
                className="inline-flex items-center gap-2 px-5 h-10 text-sm font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4" />
                <span>Generate Tests with AI</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onGoToRepository}
                className="px-5 h-10 text-sm font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active transition-colors whitespace-nowrap"
              >
                Analyze Repository
              </button>
            )}
            <button
              type="button"
              onClick={() => handleCreateCustomForRepo(activeGroup.repoFullName)}
              className="inline-flex items-center gap-1.5 px-5 h-10 text-sm font-medium text-ink bg-canvas border border-hairline rounded-lg hover:bg-surface-card transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add Custom Test</span>
            </button>
          </div>
        </section>
      ) : (
        /* Filter, Selection & Suite Toolbar */
        <section className="bg-surface-soft border border-hairline rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-hairline flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-body-strong cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={(e) =>
                    onSelectAllForRepo(activeGroup.repoFullName, e.target.checked)
                  }
                  className="w-4 h-4 rounded border-hairline text-primary accent-primary focus:ring-primary"
                />
                <span className="tabular-nums">
                  {selectedTests.length} of {repoTests.length} selected
                </span>
              </label>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-muted-soft absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter test cases..."
                  className="h-9 pl-8 pr-3 text-xs bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15 w-48 sm:w-56"
                />
              </div>

              <div className="inline-flex items-center gap-0.5 p-1 bg-surface-card border border-hairline rounded-lg">
                {(['All', 'Critical', 'High', 'Medium'] as const).map((level) => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setPriorityFilter(level)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      priorityFilter === level
                        ? 'bg-canvas text-ink'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    {level}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCreateCustomForRepo(activeGroup.repoFullName)}
                className="inline-flex items-center gap-1.5 px-3.5 h-9 text-xs font-medium text-ink bg-canvas border border-hairline rounded-lg hover:bg-surface-card transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Test</span>
              </button>
              <button
                type="button"
                onClick={handleExportSpec}
                className="inline-flex items-center gap-1.5 px-3.5 h-9 text-xs font-medium text-ink bg-canvas border border-hairline rounded-lg hover:bg-surface-card transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export .spec.ts</span>
              </button>
            </div>
          </div>

          {/* Test Cases List */}
          <div className="divide-y divide-hairline bg-canvas">
            {filteredTests.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted">
                No test cases match your current search or priority filter.
              </div>
            ) : (
              filteredTests.map((tc, index) => {
                const isExpanded = expandedId === tc.id;
                return (
                  <div key={tc.id} className="bg-canvas">
                    <div className="px-5 py-4 flex items-start gap-3.5 hover:bg-surface-soft/60 transition-colors">
                      <input
                        type="checkbox"
                        checked={tc.selected}
                        onChange={() => onToggleSelect(tc.id)}
                        aria-label={`Select ${tc.title}`}
                        className="mt-1 w-4 h-4 rounded border-hairline text-primary accent-primary focus:ring-primary shrink-0"
                      />

                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : tc.id)}
                        className="flex-1 text-left min-w-0 space-y-1 focus-visible:outline-none"
                      >
                        <div className="flex items-center gap-2">
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4 text-muted-soft shrink-0" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-muted-soft shrink-0" />
                          )}
                          <span className="font-mono text-xs text-muted-soft tabular-nums shrink-0">
                            {String(index + 1).padStart(2, '0')}.
                          </span>
                          <span className="text-sm font-medium text-ink truncate">
                            {tc.title}
                          </span>
                        </div>
                        <p className="text-xs text-body pl-6 line-clamp-2 leading-relaxed">
                          {tc.description}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-6 text-xs text-muted">
                          <span>{tc.category}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              tc.priority === 'Critical'
                                ? 'text-error-text font-medium'
                                : tc.priority === 'High'
                                  ? 'text-warning-text font-medium'
                                  : 'text-muted'
                            }
                          >
                            {tc.priority} priority
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{tc.targetPath}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {tc.steps.length} steps
                          </span>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={isExecuting}
                          onClick={() =>
                            onExecuteTests([tc], {
                              repoFullName: activeGroup.repoFullName,
                              targetUrl: repoTargetUrl,
                            })
                          }
                          title="Run this test case"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-surface-card rounded-lg disabled:opacity-40 transition-colors whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Run</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openInlineAiPrompt(tc)}
                          title="Edit this test case using an AI prompt"
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                            aiTargetId === tc.id
                              ? 'bg-surface-card text-ink'
                              : 'text-body-strong hover:bg-surface-soft'
                          }`}
                        >
                          <Sparkles className="w-3.5 h-3.5 text-primary" />
                          <span className="hidden sm:inline">AI Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingTest(tc)}
                          title="Edit test case and Playwright script"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-body-strong hover:bg-surface-soft rounded-lg transition-colors whitespace-nowrap"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateTestCase(tc.id)}
                          aria-label={`Duplicate ${tc.title}`}
                          title="Duplicate test case"
                          className="p-1.5 text-muted-soft hover:text-ink hover:bg-surface-soft rounded-lg transition-colors"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTestCase(tc.id)}
                          aria-label={`Delete ${tc.title}`}
                          title="Delete test case"
                          className="p-1.5 text-muted-soft hover:text-error hover:bg-error-bg rounded-lg transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Inline Targeted AI Prompt Edit Bar */}
                    {(aiTargetId === tc.id || lastAiEdit?.testId === tc.id) && (
                      <div className="px-5 py-3.5 pl-12 border-t border-hairline-soft bg-surface-card/70 space-y-2.5">
                        {aiTargetId === tc.id && (
                          <form
                            onSubmit={(e) => void handleInlineAiSubmit(e, tc)}
                            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                          >
                            <div className="relative flex-1">
                              <Sparkles className="w-3.5 h-3.5 text-primary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                type="text"
                                value={aiPromptText}
                                onChange={(e) => setAiPromptText(e.target.value)}
                                disabled={aiEditingId === tc.id}
                                placeholder="Prompt to edit this test case (e.g., Add a step to submit invalid email and assert error text)..."
                                className="w-full h-9 pl-8 pr-3 text-xs bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15 disabled:opacity-60"
                              />
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="submit"
                                disabled={aiEditingId === tc.id || aiPromptText.trim().length < 3}
                                className="inline-flex items-center gap-1.5 px-3.5 h-9 text-xs font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active disabled:bg-primary-disabled disabled:text-muted transition-colors whitespace-nowrap"
                              >
                                {aiEditingId === tc.id ? (
                                  <>
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    <span>Updating...</span>
                                  </>
                                ) : (
                                  <>
                                    <Sparkles className="w-3.5 h-3.5" />
                                    <span>Apply with AI</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAiTargetId(null);
                                  setAiError(null);
                                }}
                                aria-label="Close AI prompt bar"
                                className="p-2 text-muted hover:text-ink rounded-lg"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </form>
                        )}

                        {aiError?.testId === tc.id && (
                          <div className="flex items-center gap-2 text-xs text-error-text">
                            <AlertCircle className="w-3.5 h-3.5 text-error shrink-0" />
                            <span>{aiError.message}</span>
                          </div>
                        )}

                        {lastAiEdit?.testId === tc.id && (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-success-text bg-success-bg border border-success-border rounded-lg px-3.5 py-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <CheckCircle2 className="w-3.5 h-3.5 text-success-icon shrink-0" />
                              <span className="truncate sm:whitespace-normal">
                                {lastAiEdit.summary}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleUndoAiEdit(tc.id)}
                                className="inline-flex items-center gap-1 font-medium text-success-text hover:underline whitespace-nowrap"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Undo</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setLastAiEdit(null)}
                                aria-label="Dismiss update summary"
                                className="text-success-icon hover:text-ink"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Expanded Preview: Steps + Dark Code-Window Playwright Script */}
                    {isExpanded && (
                      <div className="px-5 pb-6 pt-2 pl-12 grid grid-cols-1 lg:grid-cols-12 gap-5 border-t border-hairline-soft bg-surface-soft/50">
                        <div className="lg:col-span-5 space-y-2.5 pt-3">
                          <div className="flex items-center justify-between">
                            <h4 className="text-xs font-medium text-ink">
                              Planned Steps
                            </h4>
                            {tc.sourceFiles.length > 0 && (
                              <span className="text-xs font-mono text-muted-soft truncate max-w-[180px]">
                                {tc.sourceFiles[0]}
                              </span>
                            )}
                          </div>
                          <ol className="space-y-2.5">
                            {tc.steps.map((step, sIdx) => (
                              <li
                                key={step.id}
                                className="text-xs flex items-start gap-2.5 text-body"
                              >
                                <span className="font-mono text-muted-soft tabular-nums shrink-0">
                                  {sIdx + 1}.
                                </span>
                                <div className="min-w-0 space-y-0.5">
                                  <p className="text-ink">{step.description}</p>
                                  <p className="font-mono text-[11px] text-muted break-all">
                                    {step.action}
                                    {step.selector ? ` · ${step.selector}` : ''}
                                    {step.value ? ` · "${step.value}"` : ''}
                                  </p>
                                </div>
                              </li>
                            ))}
                          </ol>
                        </div>

                        <div className="lg:col-span-7 space-y-2 pt-3">
                          <div className="flex items-center justify-between">
                            <h4 className="text-xs font-medium text-ink">
                              Playwright Script Preview
                            </h4>
                            <button
                              type="button"
                              onClick={() => setEditingTest(tc)}
                              className="text-xs font-medium text-primary hover:text-primary-active hover:underline"
                            >
                              Edit script
                            </button>
                          </div>
                          <pre className="p-4 text-xs font-mono leading-relaxed bg-surface-dark text-on-dark rounded-xl border border-white/10 overflow-x-auto">
                            {tc.playwrightScript}
                          </pre>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {editingTest && (
        <TestCaseEditorModal
          testCase={editingTest}
          onPromptEdit={(draft, prompt) => onPromptEditTestCase(draft, prompt, false)}
          onSave={(updated) => {
            onUpdateTestCase(updated);
            setEditingTest(null);
          }}
          onClose={() => setEditingTest(null)}
        />
      )}
    </div>
  );
}
