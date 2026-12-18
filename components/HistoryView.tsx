'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  ExternalLink,
  Trash2,
  Eye,
  Download,
  FileSpreadsheet,
  History as HistoryIcon,
} from 'lucide-react';
import { downloadTextFile, generateHistoryCsv } from '@/lib/report-export';
import { isTrustedBrowserbaseUrl } from '@/lib/security';
import type { ExecutionRun } from '@/lib/types';
import ReportPreviewModal from './ReportPreviewModal';
import GitHubIcon from './GitHubIcon';

interface HistoryViewProps {
  runs: ExecutionRun[];
  onInspectRun: (run: ExecutionRun) => void;
  onDeleteRun: (runId: string) => void;
  onClearHistory: () => void;
}

export default function HistoryView({
  runs,
  onInspectRun,
  onDeleteRun,
  onClearHistory,
}: HistoryViewProps) {
  const [exportingRun, setExportingRun] = useState<ExecutionRun | null>(null);

  const handleExportHistoryCsv = () => {
    const csv = generateHistoryCsv(runs);
    const datePart = new Date().toISOString().slice(0, 10);
    downloadTextFile(
      csv,
      `verity-qa-run-history-${datePart}.csv`,
      'text/csv;charset=utf-8'
    );
  };

  if (runs.length === 0) {
    return (
      <div className="max-w-4xl mx-auto">
        <div className="bg-surface-card border border-hairline rounded-xl p-10 text-center space-y-3">
          <div className="mx-auto w-11 h-11 rounded-xl bg-canvas border border-hairline flex items-center justify-center text-primary">
            <HistoryIcon className="w-5 h-5" />
          </div>
          <h2 className="font-display text-2xl font-medium tracking-[-0.02em] text-ink">
            No execution history yet
          </h2>
          <p className="text-sm text-body max-w-md mx-auto leading-relaxed">
            Completed cloud browser test runs, pass/fail descriptions, and Browserbase session recording links will appear here.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-medium tracking-[-0.02em] text-ink">
            Run History
          </h1>
          <p className="text-sm text-body">
            Inspect previous cloud browser test executions, export QA reports, and open recorded Browserbase sessions.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportHistoryCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-body-strong bg-surface-soft border border-hairline rounded-lg hover:bg-surface-card transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-muted" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={onClearHistory}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-muted bg-canvas border border-hairline rounded-lg hover:bg-surface-soft hover:text-ink transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear History</span>
          </button>
        </div>
      </div>

      <section className="bg-canvas border border-hairline rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-hairline bg-surface-soft text-xs font-medium text-muted">
                <th className="py-3.5 px-5">Status</th>
                <th className="py-3.5 px-4">Repository &amp; Target URL</th>
                <th className="py-3.5 px-4 text-right">Passed / Failed</th>
                <th className="py-3.5 px-4 text-right">Duration</th>
                <th className="py-3.5 px-4">Executed At</th>
                <th className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline-soft text-sm">
              {runs.map((run) => {
                const allPassed = run.failedTests === 0 && run.status === 'completed';
                const replayUrl = isTrustedBrowserbaseUrl(run.replayUrl)
                  ? run.replayUrl
                  : undefined;

                return (
                  <tr
                    key={run.id}
                    className="hover:bg-surface-soft/70 transition-colors"
                  >
                    <td className="py-3.5 px-5 whitespace-nowrap">
                      {allPassed ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-success-text">
                          <CheckCircle2 className="w-4 h-4 text-success-icon" />
                          <span>Passed</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-error-text">
                          <XCircle className="w-4 h-4 text-error" />
                          <span>Failed</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 max-w-xs">
                      <p className="font-medium text-ink flex items-center gap-1.5 min-w-0">
                        {run.repoFullName && run.repoFullName !== 'Custom Suite' && (
                          <GitHubIcon className="w-3.5 h-3.5 text-ink/80 shrink-0" />
                        )}
                        <span className="truncate">{run.repoFullName || 'Custom Suite'}</span>
                      </p>
                      <p className="text-xs font-mono text-muted truncate">
                        {run.targetUrl}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      <span className="text-success-text font-medium">
                        {run.passedTests} passed
                      </span>
                      <span className="text-muted-soft"> · </span>
                      <span
                        className={
                          run.failedTests > 0
                            ? 'text-error-text font-medium'
                            : 'text-muted'
                        }
                      >
                        {run.failedTests} failed
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs text-body tabular-nums whitespace-nowrap">
                      {(run.totalDurationMs / 1000).toFixed(2)}s
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-muted tabular-nums whitespace-nowrap">
                      {new Date(run.startedAt).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onInspectRun(run)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-surface-card rounded-lg transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Inspect</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setExportingRun(run)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-body-strong hover:text-ink hover:bg-surface-card rounded-lg transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Export</span>
                        </button>
                        {replayUrl && (
                          <a
                            href={replayUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-muted hover:text-ink hover:bg-surface-card rounded-lg transition-colors"
                          >
                            <span>Replay</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteRun(run.id)}
                          aria-label="Delete run from history"
                          className="p-1.5 text-muted-soft hover:text-error hover:bg-error-bg rounded-lg transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {exportingRun && (
        <ReportPreviewModal
          run={exportingRun}
          onClose={() => setExportingRun(null)}
        />
      )}
    </div>
  );
}
