'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Loader2,
  Circle,
  Monitor,
  Film,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  ExternalLink,
  RefreshCw,
  AlertCircle,
  Square,
  FileCode2,
  Sparkles,
  Wand2,
  SlidersHorizontal,
} from 'lucide-react';
import { isTrustedBrowserbaseUrl } from '@/lib/security';
import type {
  ExecutionRun,
  StepErrorAnalysis,
  StepExecutionLog,
  TestCase,
  TestExecutionResult,
} from '@/lib/types';
import ExportReportMenu from './ExportReportMenu';

interface ExecutionViewProps {
  authToken: string | null;
  run: ExecutionRun | null;
  testCases: TestCase[];
  statusMessage: string | null;
  runError: string | null;
  isExecuting: boolean;
  browserbaseApiKey: string;
  onStopExecution: () => void;
  onGoToSuite: () => void;
  onOpenRepoInSuite: (repoFullName: string) => void;
  onFixTestCaseWithAi: (
    testCase: TestCase,
    prompt: string
  ) => Promise<{ testCase: TestCase; changeSummary: string }>;
  onRerunTestCase: (
    testCase: TestCase,
    repoContext: { repoFullName?: string; targetUrl?: string }
  ) => void;
  onOpenSettings: () => void;
}

interface StepAiAssistState {
  analyzing: boolean;
  analysis?: StepErrorAnalysis;
  analysisError?: string;
  showPromptEditor?: boolean;
  customFixPrompt?: string;
  fixing?: boolean;
  fixError?: string;
  fixedSummary?: string;
  updatedTestCase?: TestCase;
}

interface RecordedFrame {
  testId: string;
  testTitle: string;
  stepIndex: number;
  action: string;
  description: string;
  status: 'running' | 'passed' | 'failed';
  detail?: string;
  screenshot: string;
}

interface RecordingCheckState {
  loading: boolean;
  recordingAvailable?: boolean;
  eventCount?: number;
  status?: string;
  error?: string;
}

export default function ExecutionView({
  authToken,
  run,
  testCases,
  statusMessage,
  runError,
  isExecuting,
  browserbaseApiKey,
  onStopExecution,
  onGoToSuite,
  onOpenRepoInSuite,
  onFixTestCaseWithAi,
  onRerunTestCase,
  onOpenSettings,
}: ExecutionViewProps) {
  const [manualTab, setManualTab] = useState<{ runId: string; tab: 'live' | 'recording' } | null>(
    null
  );
  const [selectedTestId, setSelectedTestId] = useState<string | null>(null);
  const [frameIndex, setFrameIndex] = useState<number>(0);
  const [isPlayingFrames, setIsPlayingFrames] = useState<boolean>(false);
  const [recordingCheck, setRecordingCheck] = useState<RecordingCheckState>({
    loading: false,
  });
  const [stepAiState, setStepAiState] = useState<Record<string, StepAiAssistState>>({});

  const viewerTab: 'live' | 'recording' =
    manualTab && manualTab.runId === run?.id
      ? manualTab.tab
      : run?.status === 'running' && run.liveViewUrl
        ? 'live'
        : 'recording';

  const setViewerTab = (tab: 'live' | 'recording') => {
    if (run?.id) {
      setManualTab({ runId: run.id, tab });
    }
  };

  // Flatten all captured step screenshots into a playable visual timeline
  const frames: RecordedFrame[] = useMemo(() => {
    if (!run) return [];
    const list: RecordedFrame[] = [];
    for (const res of run.results) {
      for (const step of res.steps) {
        if (step.screenshot) {
          list.push({
            testId: res.testId,
            testTitle: res.title,
            stepIndex: step.stepIndex,
            action: step.action,
            description: step.description,
            status: step.status,
            detail: step.detail,
            screenshot: step.screenshot,
          });
        }
      }
    }
    return list;
  }, [run]);

  const safeFrameIndex = frames.length > 0 ? Math.min(frameIndex, frames.length - 1) : 0;
  const activeFrame = frames[safeFrameIndex] || null;

  // Frame auto-playback interval
  useEffect(() => {
    if (!isPlayingFrames || frames.length <= 1) return;
    const timer = setInterval(() => {
      setFrameIndex((prev) => {
        if (prev >= frames.length - 1) {
          setIsPlayingFrames(false);
          return prev;
        }
        return prev + 1;
      });
    }, 1200);
    return () => clearInterval(timer);
  }, [isPlayingFrames, frames.length]);

  const handleCheckBrowserbaseRecording = async () => {
    if (!run?.browserbaseSessionId) return;
    setRecordingCheck({ loading: true });
    try {
      const headers: Record<string, string> = {};
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
      if (browserbaseApiKey) headers['x-browserbase-api-key'] = browserbaseApiKey;
      const res = await fetch(
        `/api/browserbase/recording?sessionId=${encodeURIComponent(run.browserbaseSessionId)}`,
        { credentials: 'include', headers }
      );
      const data = (await res.json()) as {
        recordingAvailable?: boolean;
        eventCount?: number;
        status?: string;
        error?: string;
      };
      if (!res.ok) {
        setRecordingCheck({
          loading: false,
          error: data.error || 'Could not fetch Browserbase recording metadata.',
        });
        return;
      }
      setRecordingCheck({
        loading: false,
        recordingAvailable: Boolean(data.recordingAvailable),
        eventCount: data.eventCount ?? 0,
        status: data.status,
      });
    } catch {
      setRecordingCheck({
        loading: false,
        error: 'Network error while checking Browserbase recording.',
      });
    }
  };

  const findMatchingTestCase = (res: TestExecutionResult): TestCase | null => {
    const byId = testCases.find((tc) => tc.id === res.testId);
    if (byId) return byId;
    const normalizedTitle = res.title.trim().toLowerCase();
    const runRepo = (run?.repoFullName || '').trim().toLowerCase();
    const byRepoAndTitle = testCases.find(
      (tc) =>
        tc.title.trim().toLowerCase() === normalizedTitle &&
        (!runRepo || (tc.repoFullName || '').trim().toLowerCase() === runRepo)
    );
    return byRepoAndTitle || null;
  };

  const getStepKey = (testId: string, stepIndex: number) =>
    `${run?.id || 'run'}:${testId}:${stepIndex}`;

  const handleAnalyzeStepError = async (
    res: TestExecutionResult,
    step: StepExecutionLog
  ) => {
    if (!run) return;
    const key = getStepKey(res.testId, step.stepIndex);
    const matchedTestCase = findMatchingTestCase(res);

    // Find best available screenshot for visual debugging context
    let bestScreenshot = step.screenshot || res.finalScreenshot;
    if (!bestScreenshot) {
      for (let i = res.steps.length - 1; i >= 0; i--) {
        if (res.steps[i].stepIndex <= step.stepIndex && res.steps[i].screenshot) {
          bestScreenshot = res.steps[i].screenshot;
          break;
        }
      }
    }

    setStepAiState((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        analyzing: true,
        analysisError: undefined,
        fixError: undefined,
      },
    }));

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

      const response = await fetch('/api/tests/analyze-error', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          testTitle: res.title,
          targetUrl: run.targetUrl,
          repoFullName: run.repoFullName,
          testCase: matchedTestCase,
          failedStep: {
            stepIndex: step.stepIndex,
            action: step.action,
            description: step.description,
            status: step.status,
            durationMs: step.durationMs,
            detail: step.detail,
            timestamp: step.timestamp,
          },
          allStepLogs: res.steps.map((s) => ({
            stepIndex: s.stepIndex,
            action: s.action,
            description: s.description,
            status: s.status,
            durationMs: s.durationMs,
            detail: s.detail,
          })),
          screenshot: bestScreenshot,
        }),
      });

      const rawText = await response.text();
      let data: { analysis?: StepErrorAnalysis; error?: string } = {};
      try {
        data = JSON.parse(rawText) as typeof data;
      } catch {
        throw new Error(
          `Server returned an unexpected response (HTTP ${response.status}). Please retry.`
        );
      }

      if (!response.ok || !data.analysis) {
        throw new Error(
          data.error || `Failed to analyze step error with AI (HTTP ${response.status}).`
        );
      }

      setStepAiState((prev) => ({
        ...prev,
        [key]: {
          ...prev[key],
          analyzing: false,
          analysis: data.analysis,
          customFixPrompt: data.analysis!.fixPrompt,
          analysisError: undefined,
          fixedSummary: undefined,
          fixError: undefined,
        },
      }));
    } catch (err) {
      setStepAiState((prev) => ({
        ...prev,
        [key]: {
          ...prev[key],
          analyzing: false,
          analysisError:
            err instanceof Error ? err.message : 'Failed to analyze step error with AI.',
        },
      }));
    }
  };

  const handleApplyAiFix = async (res: TestExecutionResult, step: StepExecutionLog) => {
    const key = getStepKey(res.testId, step.stepIndex);
    const state = stepAiState[key];
    const matchedTestCase = findMatchingTestCase(res);

    if (!matchedTestCase) {
      setStepAiState((prev) => ({
        ...prev,
        [key]: {
          ...prev[key],
          fixError: 'Original test case was not found in your saved Test Suite.',
        },
      }));
      return;
    }

    const fixPrompt = (state?.customFixPrompt || state?.analysis?.fixPrompt || '').trim();
    if (!fixPrompt) {
      setStepAiState((prev) => ({
        ...prev,
        [key]: {
          ...prev[key],
          fixError: 'Please provide a fix instruction before applying.',
        },
      }));
      return;
    }

    setStepAiState((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        fixing: true,
        fixError: undefined,
      },
    }));

    try {
      const result = await onFixTestCaseWithAi(matchedTestCase, fixPrompt);
      setStepAiState((prev) => ({
        ...prev,
        [key]: {
          ...prev[key],
          fixing: false,
          fixError: undefined,
          fixedSummary: result.changeSummary,
          updatedTestCase: result.testCase,
          showPromptEditor: false,
        },
      }));
    } catch (err) {
      setStepAiState((prev) => ({
        ...prev,
        [key]: {
          ...prev[key],
          fixing: false,
          fixError:
            err instanceof Error ? err.message : 'Failed to update test case with AI.',
        },
      }));
    }
  };

  if (!run && !runError && !isExecuting) {
    return (
      <div className="max-w-4xl mx-auto">
        <div className="bg-surface-card border border-hairline rounded-xl p-10 text-center space-y-4">
          <div className="mx-auto w-11 h-11 rounded-xl bg-canvas border border-hairline flex items-center justify-center text-primary">
            <Monitor className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-2xl font-medium tracking-[-0.02em] text-ink">
              No active cloud browser run
            </h2>
            <p className="text-sm text-body max-w-md mx-auto leading-relaxed">
              Select specific test cases or your entire suite in the Test Suite view to start a real Browserbase cloud execution with live logs and visual recording.
            </p>
          </div>
          <div className="pt-2">
            <button
              type="button"
              onClick={onGoToSuite}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active transition-colors whitespace-nowrap"
            >
              <FileCode2 className="w-4 h-4" />
              <span>Open Test Suite</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeTest =
    run?.results.find((r) => r.testId === selectedTestId) ||
    run?.results.find((r) => r.status === 'running') ||
    run?.results[0] ||
    null;

  const validLiveUrl = isTrustedBrowserbaseUrl(run?.liveViewUrl)
    ? run?.liveViewUrl
    : undefined;
  const validReplayUrl = isTrustedBrowserbaseUrl(run?.replayUrl)
    ? run?.replayUrl
    : undefined;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Error Banner */}
      {runError && (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-error-bg border border-error-border text-sm text-error-text"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-error shrink-0 mt-0.5" />
            <span>{runError}</span>
          </div>
          {(runError.toLowerCase().includes('browserbase') ||
            runError.toLowerCase().includes('settings')) && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="text-xs font-medium text-error-text underline hover:text-ink whitespace-nowrap shrink-0 self-start sm:self-center"
            >
              Open Browserbase Settings
            </button>
          )}
        </div>
      )}

      {/* Run Summary Header */}
      {run && (
        <section className="bg-surface-card border border-hairline rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2 text-xs font-medium">
                {run.status === 'running' ? (
                  <span className="inline-flex items-center gap-1.5 text-primary">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{statusMessage || 'Executing tests in Browserbase cloud browser...'}</span>
                  </span>
                ) : run.failedTests === 0 && run.status === 'completed' ? (
                  <span className="inline-flex items-center gap-1.5 text-success-text">
                    <CheckCircle2 className="w-3.5 h-3.5 text-success-icon" />
                    <span>All tests passed</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-error-text">
                    <XCircle className="w-3.5 h-3.5 text-error" />
                    <span>Execution finished with failures</span>
                  </span>
                )}
              </div>
              <h1 className="font-display text-2xl font-medium tracking-[-0.02em] text-ink truncate">
                {run.targetUrl}
              </h1>
              <p className="text-xs text-muted font-mono">
                {run.repoFullName || 'Custom Suite'}
                {run.browserbaseSessionId && <> · Session {run.browserbaseSessionId}</>}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isExecuting && (
                <button
                  type="button"
                  onClick={onStopExecution}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-error-text bg-error-bg border border-error-border rounded-lg hover:bg-error-bg-hover transition-colors whitespace-nowrap"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>Stop Run</span>
                </button>
              )}
              {validReplayUrl && (
                <a
                  href={validReplayUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-body-strong bg-canvas border border-hairline rounded-lg hover:bg-surface-soft transition-colors whitespace-nowrap"
                >
                  <span>Browserbase Replay</span>
                  <ExternalLink className="w-3.5 h-3.5 text-muted" />
                </a>
              )}
              <ExportReportMenu run={run} disabled={isExecuting} />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 pt-4 border-t border-hairline">
            <div>
              <p className="text-xs text-muted">Total Tests</p>
              <p className="mt-1 text-xl font-medium font-mono tabular-nums text-ink">
                {run.totalTests}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted">Passed</p>
              <p className="mt-1 text-xl font-medium font-mono tabular-nums text-success-text">
                {run.passedTests}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted">Failed</p>
              <p className="mt-1 text-xl font-medium font-mono tabular-nums text-error-text">
                {run.failedTests}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted">Total Duration</p>
              <p className="mt-1 text-xl font-medium font-mono tabular-nums text-ink">
                {run.totalDurationMs > 0
                  ? `${(run.totalDurationMs / 1000).toFixed(2)}s`
                  : isExecuting
                    ? 'Running...'
                    : '0.00s'}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Stacked Full-Width Layout: Live View / Visual Recording on top, Execution Logs below */}
      {run && (
        <div className="space-y-6">
          {/* Full-Width Live Browserbase View & Visual Recording */}
          <section className="w-full bg-surface-soft border border-hairline rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-hairline bg-surface-card/60 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 p-1 bg-surface-cream-strong/70 rounded-lg">
                <button
                  type="button"
                  onClick={() => setViewerTab('live')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    viewerTab === 'live'
                      ? 'bg-canvas text-ink shadow-xs'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Live Cloud Browser</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewerTab('recording')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    viewerTab === 'recording'
                      ? 'bg-canvas text-ink shadow-xs'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  <Film className="w-3.5 h-3.5" />
                  <span className="tabular-nums">Visual Recording ({frames.length})</span>
                </button>
              </div>

              {run.browserbaseSessionId && (
                <button
                  type="button"
                  onClick={handleCheckBrowserbaseRecording}
                  disabled={recordingCheck.loading}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:text-primary-active whitespace-nowrap disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${recordingCheck.loading ? 'animate-spin' : ''}`}
                  />
                  <span>Check Browserbase Recording</span>
                </button>
              )}
            </div>

            {/* Live Browserbase Debug Iframe */}
            {viewerTab === 'live' && (
              <div className="p-4 sm:p-5 space-y-3">
                {validLiveUrl && run.status === 'running' ? (
                  <div className="aspect-[16/9] max-h-[72vh] w-full bg-surface-dark rounded-xl overflow-hidden border border-white/10">
                    <iframe
                      src={validLiveUrl}
                      title="Browserbase Live Cloud Browser View"
                      className="w-full h-full border-0"
                      sandbox="allow-scripts allow-same-origin allow-forms"
                    />
                  </div>
                ) : (
                  <div className="aspect-[16/9] max-h-[56vh] w-full bg-canvas border border-hairline rounded-xl flex flex-col items-center justify-center p-6 text-center space-y-2">
                    <Monitor className="w-6 h-6 text-muted-soft" />
                    <p className="text-sm font-medium text-ink">
                      {run.status === 'running'
                        ? 'Connecting to Browserbase live debug view...'
                        : 'Cloud browser session has ended'}
                    </p>
                    <p className="text-xs text-muted max-w-sm leading-relaxed">
                      {run.status === 'running'
                        ? 'Live viewport stream will appear here as soon as Browserbase returns the debugger URL.'
                        : 'Switch to Visual Recording to scrub through captured frames or open the full Browserbase Session Replay.'}
                    </p>
                    {run.status !== 'running' && frames.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setViewerTab('recording')}
                        className="mt-2 px-3.5 py-1.5 text-xs font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active transition-colors"
                      >
                        Play Visual Recording
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Visual Recording Player */}
            {viewerTab === 'recording' && (
              <div className="p-4 sm:p-5 space-y-4">
                {activeFrame ? (
                  <>
                    <div className="aspect-[16/9] max-h-[72vh] w-full bg-surface-dark rounded-xl overflow-hidden border border-white/10 flex items-center justify-center">
                      {activeFrame.screenshot.startsWith('data:image/jpeg;base64,') && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={activeFrame.screenshot}
                          alt={`Browserbase capture: ${activeFrame.testTitle} - Step ${activeFrame.stepIndex + 1}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      )}
                    </div>

                    {/* Player Controls */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setIsPlayingFrames(false);
                              setFrameIndex((i) => Math.max(0, i - 1));
                            }}
                            disabled={safeFrameIndex === 0}
                            aria-label="Previous frame"
                            className="p-2 text-body-strong bg-canvas border border-hairline rounded-lg hover:bg-surface-card disabled:opacity-40 transition-colors"
                          >
                            <SkipBack className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (safeFrameIndex >= frames.length - 1) {
                                setFrameIndex(0);
                              }
                              setIsPlayingFrames((p) => !p);
                            }}
                            disabled={frames.length <= 1}
                            aria-label={isPlayingFrames ? 'Pause playback' : 'Play playback'}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active disabled:bg-primary-disabled disabled:text-muted transition-colors whitespace-nowrap"
                          >
                            {isPlayingFrames ? (
                              <>
                                <Pause className="w-3.5 h-3.5" />
                                <span>Pause</span>
                              </>
                            ) : (
                              <>
                                <Play className="w-3.5 h-3.5" />
                                <span>Play Recording</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsPlayingFrames(false);
                              setFrameIndex((i) => Math.min(frames.length - 1, i + 1));
                            }}
                            disabled={safeFrameIndex >= frames.length - 1}
                            aria-label="Next frame"
                            className="p-2 text-body-strong bg-canvas border border-hairline rounded-lg hover:bg-surface-card disabled:opacity-40 transition-colors"
                          >
                            <SkipForward className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <span className="font-mono text-xs text-muted tabular-nums">
                          Frame {safeFrameIndex + 1} / {frames.length}
                        </span>
                      </div>

                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, frames.length - 1)}
                        value={safeFrameIndex}
                        onChange={(e) => {
                          setIsPlayingFrames(false);
                          setFrameIndex(Number(e.target.value));
                        }}
                        aria-label="Scrub recording timeline"
                        className="w-full accent-primary cursor-pointer"
                      />

                      <div className="p-3.5 bg-canvas border border-hairline rounded-lg space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-ink truncate">
                            {activeFrame.testTitle}
                          </span>
                          <span
                            className={`font-medium shrink-0 ${
                              activeFrame.status === 'passed'
                                ? 'text-success-text'
                                : 'text-error-text'
                            }`}
                          >
                            {activeFrame.status === 'passed' ? 'Passed' : 'Failed'}
                          </span>
                        </div>
                        <p className="text-body">
                          Step {activeFrame.stepIndex + 1} ({activeFrame.action}):{' '}
                          {activeFrame.description}
                        </p>
                        {activeFrame.detail && (
                          <p className="font-mono text-[11px] text-muted">
                            {activeFrame.detail}
                          </p>
                        )}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="aspect-[16/9] max-h-[56vh] w-full bg-canvas border border-hairline rounded-xl flex flex-col items-center justify-center p-6 text-center space-y-2">
                    <Film className="w-6 h-6 text-muted-soft" />
                    <p className="text-sm font-medium text-ink">
                      No captured visual frames yet
                    </p>
                    <p className="text-xs text-muted max-w-sm leading-relaxed">
                      Visual step frames appear automatically as each Playwright action completes in the Browserbase cloud browser.
                    </p>
                  </div>
                )}

                {/* Browserbase Native Recording Status */}
                {run.browserbaseSessionId && (
                  <div className="pt-3 border-t border-hairline flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="text-body">
                      {recordingCheck.error ? (
                        <span className="text-error-text">{recordingCheck.error}</span>
                      ) : recordingCheck.recordingAvailable ? (
                        <span className="text-success-text font-medium">
                          Browserbase DOM recording ready ({recordingCheck.eventCount} events)
                        </span>
                      ) : recordingCheck.status ? (
                        <span>
                          Session status: {recordingCheck.status} (recording processes briefly after session close)
                        </span>
                      ) : (
                        <span>
                          Browserbase session recording enabled for session{' '}
                          <span className="font-mono text-ink">{run.browserbaseSessionId}</span>
                        </span>
                      )}
                    </div>
                    {validReplayUrl && (
                      <a
                        href={validReplayUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-primary hover:text-primary-active hover:underline whitespace-nowrap"
                      >
                        <span>Open Full Replay</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Full-Width Test Execution Logs Below Frames */}
          <section className="w-full bg-surface-soft border border-hairline rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-hairline flex items-center justify-between bg-surface-card/60">
              <h2 className="font-display text-lg font-medium tracking-[-0.015em] text-ink">
                Test Execution Logs
              </h2>
              <span className="text-xs text-muted font-mono tabular-nums">
                {run.passedTests + run.failedTests}/{run.totalTests} completed
              </span>
            </div>

            <div className="divide-y divide-hairline">
              {run.results.map((res) => {
                const isSelected = activeTest?.testId === res.testId;
                return (
                  <div key={res.testId}>
                    <button
                      type="button"
                      onClick={() => setSelectedTestId(res.testId)}
                      className={`w-full px-5 py-3.5 text-left transition-colors flex items-start justify-between gap-3 ${
                        isSelected ? 'bg-surface-card' : 'bg-canvas hover:bg-surface-soft'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        {res.status === 'passed' && (
                          <CheckCircle2 className="w-4 h-4 text-success-icon shrink-0 mt-0.5" />
                        )}
                        {res.status === 'failed' && (
                          <XCircle className="w-4 h-4 text-error shrink-0 mt-0.5" />
                        )}
                        {res.status === 'running' && (
                          <Loader2 className="w-4 h-4 text-primary animate-spin shrink-0 mt-0.5" />
                        )}
                        {res.status === 'pending' && (
                          <Circle className="w-4 h-4 text-muted-soft shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-medium text-ink">
                              {res.title}
                            </span>
                            <span
                              className={`text-xs font-medium ${
                                res.status === 'passed'
                                  ? 'text-success-text'
                                  : res.status === 'failed'
                                    ? 'text-error-text'
                                    : res.status === 'running'
                                      ? 'text-primary'
                                      : 'text-muted'
                              }`}
                            >
                              {res.status === 'passed'
                                ? 'Passed'
                                : res.status === 'failed'
                                  ? 'Failed'
                                  : res.status === 'running'
                                    ? 'Running'
                                    : 'Pending'}
                            </span>
                          </div>
                          <p
                            className={`text-xs leading-relaxed ${
                              res.status === 'failed' ? 'text-error-text' : 'text-body'
                            }`}
                          >
                            {res.summary || 'Waiting for cloud browser runner...'}
                          </p>
                        </div>
                      </div>

                      <span className="font-mono text-xs text-muted tabular-nums shrink-0">
                        {res.durationMs > 0 ? `${(res.durationMs / 1000).toFixed(2)}s` : '—'}
                      </span>
                    </button>

                    {/* Step-by-step detailed console log for selected test */}
                    {isSelected && res.steps.length > 0 && (
                      <div className="bg-surface-dark text-on-dark px-5 py-4 border-t border-white/10 space-y-3 font-mono text-xs">
                        {res.steps.map((step) => {
                          const stepKey = getStepKey(res.testId, step.stepIndex);
                          const aiAssist = stepAiState[stepKey];
                          const matchedTestCase =
                            step.status === 'failed' ? findMatchingTestCase(res) : null;

                          return (
                            <div
                              key={`${res.testId}-${step.stepIndex}`}
                              className="space-y-2"
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-start gap-2 min-w-0">
                                  <span
                                    className={`shrink-0 font-semibold ${
                                      step.status === 'passed'
                                        ? 'text-success'
                                        : step.status === 'failed'
                                          ? 'text-[#f08080]'
                                          : 'text-accent-teal'
                                    }`}
                                  >
                                    [
                                    {step.status === 'passed'
                                      ? 'PASS'
                                      : step.status === 'failed'
                                        ? 'FAIL'
                                        : 'RUN '}
                                    ]
                                  </span>
                                  <div className="min-w-0 space-y-1">
                                    <p className="text-on-dark break-words">
                                      {step.stepIndex + 1}. {step.description}
                                    </p>
                                    {step.detail && (
                                      <p
                                        className={`text-[11px] break-words ${
                                          step.status === 'failed'
                                            ? 'text-[#f5a3a3]'
                                            : 'text-on-dark-soft'
                                        }`}
                                      >
                                        {step.detail}
                                      </p>
                                    )}

                                    {/* Failed step: Analyze with AI button */}
                                    {step.status === 'failed' && !aiAssist?.analysis && (
                                      <div className="pt-1.5 font-sans flex flex-wrap items-center gap-2">
                                        <button
                                          type="button"
                                          disabled={aiAssist?.analyzing}
                                          onClick={() =>
                                            void handleAnalyzeStepError(res, step)
                                          }
                                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-on-primary bg-primary rounded-md hover:bg-primary-active disabled:opacity-60 transition-colors"
                                        >
                                          {aiAssist?.analyzing ? (
                                            <>
                                              <Loader2 className="w-3 h-3 animate-spin" />
                                              <span>Analyzing with AI...</span>
                                            </>
                                          ) : (
                                            <>
                                              <Sparkles className="w-3 h-3" />
                                              <span>Analyze with AI</span>
                                            </>
                                          )}
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </div>
                                <span className="text-on-dark-soft tabular-nums shrink-0">
                                  {step.durationMs > 0 ? `${step.durationMs}ms` : '...'}
                                </span>
                              </div>

                              {/* Analysis Error Alert */}
                              {step.status === 'failed' && aiAssist?.analysisError && (
                                <div className="ml-12 font-sans p-2.5 rounded-lg bg-[#2e1c1c] border border-[#573030] text-[11px] text-[#f5a3a3] flex items-center justify-between gap-2">
                                  <span>{aiAssist.analysisError}</span>
                                  <button
                                    type="button"
                                    onClick={() => void handleAnalyzeStepError(res, step)}
                                    className="text-on-dark underline hover:text-primary shrink-0"
                                  >
                                    Retry
                                  </button>
                                </div>
                              )}

                              {/* AI Error Analysis + Fix/Update Test Case Panel */}
                              {step.status === 'failed' && aiAssist?.analysis && (
                                <div className="ml-0 sm:ml-11 font-sans bg-surface-dark-elevated border border-white/10 rounded-lg p-3.5 space-y-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                      <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
                                      <span className="text-xs font-medium text-on-dark">
                                        AI Failure Analysis
                                      </span>
                                      <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-white/5 border border-white/10 text-accent-amber">
                                        {aiAssist.analysis.failureCategory}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={aiAssist.analyzing}
                                      onClick={() => void handleAnalyzeStepError(res, step)}
                                      className="inline-flex items-center gap-1 text-[11px] text-on-dark-soft hover:text-on-dark transition-colors disabled:opacity-50"
                                    >
                                      <RefreshCw
                                        className={`w-3 h-3 ${
                                          aiAssist.analyzing ? 'animate-spin' : ''
                                        }`}
                                      />
                                      <span>Re-analyze</span>
                                    </button>
                                  </div>

                                  <div className="space-y-1">
                                    <p className="text-[11px] uppercase tracking-[0.05em] text-on-dark-soft font-medium">
                                      Root Cause
                                    </p>
                                    <p className="text-xs text-on-dark leading-relaxed">
                                      {aiAssist.analysis.rootCause}
                                    </p>
                                  </div>

                                  {aiAssist.analysis.details.length > 0 && (
                                    <ul className="space-y-1 text-[11px] text-on-dark-soft list-disc pl-4 leading-relaxed">
                                      {aiAssist.analysis.details.map((item, idx) => (
                                        <li key={idx}>{item}</li>
                                      ))}
                                    </ul>
                                  )}

                                  <div className="p-2.5 rounded-md bg-surface-dark-soft border border-white/10 space-y-1">
                                    <p className="text-[11px] uppercase tracking-[0.05em] text-on-dark-soft font-medium">
                                      Recommended Fix
                                    </p>
                                    <p className="text-xs text-on-dark leading-relaxed">
                                      {aiAssist.analysis.suggestedFix}
                                    </p>
                                  </div>

                                  {/* Optional customizable AI fix prompt */}
                                  {aiAssist.showPromptEditor && (
                                    <div className="space-y-1.5">
                                      <label
                                        htmlFor={`fix-prompt-${stepKey}`}
                                        className="block text-[11px] text-on-dark-soft"
                                      >
                                        AI fix instruction
                                      </label>
                                      <textarea
                                        id={`fix-prompt-${stepKey}`}
                                        rows={3}
                                        value={
                                          aiAssist.customFixPrompt ??
                                          aiAssist.analysis.fixPrompt
                                        }
                                        onChange={(e) => {
                                          const value = e.target.value;
                                          setStepAiState((prev) => ({
                                            ...prev,
                                            [stepKey]: {
                                              ...prev[stepKey],
                                              customFixPrompt: value,
                                            },
                                          }));
                                        }}
                                        className="w-full rounded-md bg-surface-dark border border-white/15 px-2.5 py-2 text-xs text-on-dark placeholder:text-on-dark-soft focus:outline-none focus:border-primary"
                                      />
                                    </div>
                                  )}

                                  {aiAssist.fixError && (
                                    <p className="text-[11px] text-[#f5a3a3]">
                                      {aiAssist.fixError}
                                    </p>
                                  )}

                                  {aiAssist.fixedSummary ? (
                                    <div className="p-2.5 rounded-md bg-[#1b2b20] border border-[#2d4a36] space-y-2.5">
                                      <div className="flex items-start gap-2">
                                        <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0 mt-0.5" />
                                        <div className="space-y-0.5 min-w-0">
                                          <p className="text-xs font-medium text-[#74cf8a]">
                                            Test case updated & saved
                                          </p>
                                          <p className="text-[11px] text-on-dark leading-relaxed">
                                            {aiAssist.fixedSummary}
                                          </p>
                                        </div>
                                      </div>
                                      <div className="flex flex-wrap items-center gap-2">
                                        {aiAssist.updatedTestCase && (
                                          <button
                                            type="button"
                                            disabled={isExecuting}
                                            onClick={() =>
                                              onRerunTestCase(aiAssist.updatedTestCase!, {
                                                repoFullName: run.repoFullName,
                                                targetUrl: run.targetUrl,
                                              })
                                            }
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-on-primary bg-primary rounded-md hover:bg-primary-active disabled:opacity-50 transition-colors"
                                          >
                                            <Play className="w-3 h-3" />
                                            <span>Re-run Test</span>
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onOpenRepoInSuite(run.repoFullName)
                                          }
                                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-on-dark bg-white/5 border border-white/15 rounded-md hover:bg-white/10 transition-colors"
                                        >
                                          <FileCode2 className="w-3 h-3" />
                                          <span>View in Test Suite</span>
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <button
                                          type="button"
                                          disabled={aiAssist.fixing || !matchedTestCase}
                                          onClick={() =>
                                            void handleApplyAiFix(res, step)
                                          }
                                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-on-primary bg-primary rounded-md hover:bg-primary-active disabled:opacity-50 transition-colors"
                                        >
                                          {aiAssist.fixing ? (
                                            <>
                                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                              <span>Updating test case...</span>
                                            </>
                                          ) : (
                                            <>
                                              <Wand2 className="w-3.5 h-3.5" />
                                              <span>Fix / Update Test Case with AI</span>
                                            </>
                                          )}
                                        </button>
                                        {matchedTestCase && (
                                          <button
                                            type="button"
                                            disabled={aiAssist.fixing}
                                            onClick={() =>
                                              setStepAiState((prev) => ({
                                                ...prev,
                                                [stepKey]: {
                                                  ...prev[stepKey],
                                                  showPromptEditor:
                                                    !prev[stepKey]?.showPromptEditor,
                                                },
                                              }))
                                            }
                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-on-dark-soft bg-white/5 border border-white/10 rounded-md hover:text-on-dark hover:bg-white/10 transition-colors"
                                          >
                                            <SlidersHorizontal className="w-3 h-3" />
                                            <span>
                                              {aiAssist.showPromptEditor
                                                ? 'Hide prompt'
                                                : 'Edit prompt'}
                                            </span>
                                          </button>
                                        )}
                                      </div>
                                      {!matchedTestCase && (
                                        <span className="text-[11px] text-on-dark-soft">
                                          Test case no longer in Test Suite
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
