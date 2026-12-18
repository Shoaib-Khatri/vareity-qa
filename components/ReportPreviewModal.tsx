'use client';

import React, { useEffect, useState } from 'react';
import {
  X,
  Printer,
  Download,
  Copy,
  Check,
  CheckCircle2,
  XCircle,
  Circle,
  ExternalLink,
  FileCode,
  FileText,
  FileJson,
  Code2,
} from 'lucide-react';
import {
  downloadTextFile,
  formatDuration,
  generateHtmlReport,
  generateJsonReport,
  generateJUnitXmlReport,
  generateMarkdownReport,
  getPassRate,
  getReportBaseFilename,
  printHtmlReport,
} from '@/lib/report-export';
import { isTrustedBrowserbaseUrl } from '@/lib/security';
import type { ExecutionRun } from '@/lib/types';

interface ReportPreviewModalProps {
  run: ExecutionRun;
  onClose: () => void;
}

export default function ReportPreviewModal({ run, onClose }: ReportPreviewModalProps) {
  const [includeScreenshots, setIncludeScreenshots] = useState(true);
  const [copiedMd, setCopiedMd] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const baseName = getReportBaseFilename(run);
  const passRate = getPassRate(run);
  const allPassed = run.status === 'completed' && run.failedTests === 0;
  const replayUrl = isTrustedBrowserbaseUrl(run.replayUrl) ? run.replayUrl : undefined;

  const hasAnyScreenshots = run.results.some(
    (r) =>
      Boolean(r.finalScreenshot) ||
      r.steps.some((s) => Boolean(s.screenshot))
  );

  const handlePrintPdf = () => {
    const html = generateHtmlReport(run, { includeScreenshots });
    printHtmlReport(html);
  };

  const handleDownloadHtml = () => {
    const html = generateHtmlReport(run, { includeScreenshots });
    downloadTextFile(html, `${baseName}.html`, 'text/html;charset=utf-8');
  };

  const handleDownloadMarkdown = () => {
    const md = generateMarkdownReport(run);
    downloadTextFile(md, `${baseName}.md`, 'text/markdown;charset=utf-8');
  };

  const handleDownloadJUnit = () => {
    const xml = generateJUnitXmlReport(run);
    downloadTextFile(xml, `${baseName}.junit.xml`, 'application/xml;charset=utf-8');
  };

  const handleDownloadJson = () => {
    const json = generateJsonReport(run, { includeScreenshots });
    downloadTextFile(json, `${baseName}.json`, 'application/json;charset=utf-8');
  };

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(generateMarkdownReport(run));
      setCopiedMd(true);
      setTimeout(() => setCopiedMd(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-surface-dark/60 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qa-report-preview-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-canvas border border-hairline rounded-xl shadow-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Top Modal Header */}
        <div className="px-6 py-4 border-b border-hairline flex items-center justify-between gap-4 bg-surface-soft">
          <div className="min-w-0">
            <h2
              id="qa-report-preview-title"
              className="font-display text-xl font-medium tracking-[-0.015em] text-ink"
            >
              QA Execution Report Preview
            </h2>
            <p className="text-xs text-muted font-mono truncate mt-0.5">
              {baseName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report preview"
            className="p-1.5 text-muted hover:text-ink hover:bg-surface-card rounded-full transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Report Export Controls Strip */}
        <div className="px-6 py-3 bg-surface-soft/70 border-b border-hairline flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrintPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-body-strong bg-canvas border border-hairline rounded-lg hover:bg-surface-card transition-colors whitespace-nowrap"
            >
              <FileCode className="w-3.5 h-3.5 text-muted" />
              <span>HTML</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-body-strong bg-canvas border border-hairline rounded-lg hover:bg-surface-card transition-colors whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-muted" />
              <span>Markdown</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadJUnit}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-body-strong bg-canvas border border-hairline rounded-lg hover:bg-surface-card transition-colors whitespace-nowrap"
            >
              <Code2 className="w-3.5 h-3.5 text-muted" />
              <span>JUnit XML</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-body-strong bg-canvas border border-hairline rounded-lg hover:bg-surface-card transition-colors whitespace-nowrap"
            >
              <FileJson className="w-3.5 h-3.5 text-muted" />
              <span>JSON</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyMarkdown()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-body-strong bg-canvas border border-hairline rounded-lg hover:bg-surface-card transition-colors whitespace-nowrap"
            >
              {copiedMd ? (
                <>
                  <Check className="w-3.5 h-3.5 text-success-icon" />
                  <span className="text-success-text">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-muted" />
                  <span>Copy PR Summary</span>
                </>
              )}
            </button>
          </div>

          {hasAnyScreenshots && (
            <label className="inline-flex items-center gap-2 text-xs text-body cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeScreenshots}
                onChange={(e) => setIncludeScreenshots(e.target.checked)}
                className="rounded border-hairline accent-primary focus:ring-primary/30"
              />
              <span>Include screenshots</span>
            </label>
          )}
        </div>

        {/* Scrollable Executive Report Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-canvas">
          {/* Executive Summary Card */}
          <div className="bg-surface-card border border-hairline rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-primary">
                  Verity QA · Automated Browser Test Report
                </p>
                <h3 className="font-display text-2xl font-medium tracking-[-0.02em] text-ink truncate">
                  {run.repoFullName || 'Custom Suite'}
                </h3>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-body">
                  <span className="font-mono break-all">{run.targetUrl}</span>
                  <span>Executed {new Date(run.startedAt).toLocaleString()}</span>
                  {run.browserbaseSessionId && (
                    <span className="font-mono text-muted">
                      Session {run.browserbaseSessionId}
                    </span>
                  )}
                  {replayUrl && (
                    <a
                      href={replayUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-primary hover:text-primary-active hover:underline font-medium"
                    >
                      <span>Browserbase Replay</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>

              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-lg border shrink-0 ${
                  allPassed
                    ? 'bg-success-bg text-success-text border-success-border'
                    : 'bg-error-bg text-error-text border-error-border'
                }`}
              >
                {allPassed ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-success-icon" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 text-error" />
                )}
                <span>{allPassed ? 'All Tests Passed' : 'Failures Detected'}</span>
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 pt-4 border-t border-hairline">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-muted">Pass Rate</p>
                <p
                  className={`mt-0.5 text-lg font-medium font-mono tabular-nums ${
                    allPassed ? 'text-success-text' : 'text-error-text'
                  }`}
                >
                  {passRate}%
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-muted">Total Tests</p>
                <p className="mt-0.5 text-lg font-medium font-mono tabular-nums text-ink">
                  {run.totalTests}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-muted">Passed</p>
                <p className="mt-0.5 text-lg font-medium font-mono tabular-nums text-success-text">
                  {run.passedTests}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-muted">Failed</p>
                <p
                  className={`mt-0.5 text-lg font-medium font-mono tabular-nums ${
                    run.failedTests > 0 ? 'text-error-text' : 'text-ink'
                  }`}
                >
                  {run.failedTests}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-muted">Duration</p>
                <p className="mt-0.5 text-lg font-medium font-mono tabular-nums text-ink">
                  {formatDuration(run.totalDurationMs)}
                </p>
              </div>
            </div>

            {/* Pass-rate progress bar */}
            <div className="h-2 w-full rounded-full bg-error-border overflow-hidden">
              <div
                className="h-full bg-success transition-all"
                style={{ width: `${passRate}%` }}
              />
            </div>
          </div>

          {/* Per-test Breakdown */}
          <div className="space-y-4">
            <h4 className="text-xs font-medium uppercase tracking-wider text-muted">
              Test Results ({run.results.length})
            </h4>

            {run.results.map((res, idx) => {
              const latestShot = includeScreenshots
                ? res.finalScreenshot ||
                  [...res.steps].reverse().find((s) => Boolean(s.screenshot))?.screenshot
                : undefined;

              return (
                <article
                  key={res.testId}
                  className="bg-surface-soft border border-hairline rounded-xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs text-muted-soft">#{idx + 1}</span>
                        {res.status === 'passed' && (
                          <CheckCircle2 className="w-4 h-4 text-success-icon shrink-0" />
                        )}
                        {res.status === 'failed' && (
                          <XCircle className="w-4 h-4 text-error shrink-0" />
                        )}
                        {res.status !== 'passed' && res.status !== 'failed' && (
                          <Circle className="w-4 h-4 text-muted-soft shrink-0" />
                        )}
                        <h5 className="text-sm font-medium text-ink">{res.title}</h5>
                        <span className="text-[11px] font-medium text-body bg-surface-card border border-hairline px-2 py-0.5 rounded-md">
                          {res.category || 'Functional'}
                        </span>
                      </div>
                      <p
                        className={`text-xs ${
                          res.status === 'failed' ? 'text-error-text' : 'text-body'
                        }`}
                      >
                        {res.summary}
                      </p>
                    </div>

                    <span className="font-mono text-xs text-muted tabular-nums shrink-0">
                      {formatDuration(res.durationMs)}
                    </span>
                  </div>

                  {res.error && (
                    <div className="p-3 rounded-lg bg-error-bg border border-error-border font-mono text-xs text-error-text break-words">
                      {res.error}
                    </div>
                  )}

                  {res.steps.length > 0 && (
                    <div className="border border-hairline rounded-lg overflow-hidden bg-canvas">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-surface-card/70 border-b border-hairline text-muted">
                            <th className="py-2 px-3 w-10">#</th>
                            <th className="py-2 px-3 w-28">Action</th>
                            <th className="py-2 px-3">Step &amp; Output</th>
                            <th className="py-2 px-3 w-20">Status</th>
                            <th className="py-2 px-3 w-20 text-right">Time</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-hairline-soft">
                          {res.steps.map((step) => (
                            <tr key={`${res.testId}-step-${step.stepIndex}`}>
                              <td className="py-2 px-3 font-mono text-muted-soft">
                                {step.stepIndex + 1}
                              </td>
                              <td className="py-2 px-3 font-mono text-body-strong">
                                {step.action}
                              </td>
                              <td className="py-2 px-3">
                                <p className="text-ink font-medium">{step.description}</p>
                                {step.detail && (
                                  <p
                                    className={`font-mono text-[11px] mt-0.5 break-words ${
                                      step.status === 'failed'
                                        ? 'text-error-text'
                                        : 'text-muted'
                                    }`}
                                  >
                                    {step.detail}
                                  </p>
                                )}
                              </td>
                              <td className="py-2 px-3 font-mono font-medium">
                                <span
                                  className={
                                    step.status === 'passed'
                                      ? 'text-success-text'
                                      : step.status === 'failed'
                                        ? 'text-error-text'
                                        : 'text-muted'
                                  }
                                >
                                  {step.status.toUpperCase()}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-right font-mono text-muted tabular-nums">
                                {step.durationMs}ms
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {latestShot && latestShot.startsWith('data:image/') && (
                    <div className="border border-white/10 rounded-xl overflow-hidden bg-surface-dark">
                      <div className="px-3.5 py-2 bg-surface-dark-soft text-[11px] text-on-dark-soft font-medium border-b border-white/10">
                        Captured Browser Viewport
                      </div>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={latestShot}
                        alt={`Captured viewport for ${res.title}`}
                        referrerPolicy="no-referrer"
                        className="w-full max-h-64 object-contain"
                      />
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-hairline bg-surface-soft flex items-center justify-between gap-3">
          <p className="text-xs text-muted">
            HTML reports are fully self-contained and can be opened offline by stakeholders.
          </p>
          <button
            type="button"
            onClick={handleDownloadHtml}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download HTML Report</span>
          </button>
        </div>
      </div>
    </div>
  );
}
