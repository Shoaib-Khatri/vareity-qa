import { isTrustedBrowserbaseUrl } from './security';
import type { ExecutionRun, TestExecutionResult } from './types';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function isSafeHttpUrl(url: string | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isSafeScreenshotDataUri(src: string | undefined): src is string {
  if (!src) return false;
  return (
    src.startsWith('data:image/jpeg;base64,') ||
    src.startsWith('data:image/png;base64,')
  );
}

export function getReportBaseFilename(run: ExecutionRun): string {
  const repoSlug = (run.repoFullName || 'qa-suite')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const datePart = new Date(run.startedAt).toISOString().slice(0, 10);
  const idPart = run.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(-8);
  return `verity-qa-report-${repoSlug || 'suite'}-${datePart}-${idPart || 'run'}`;
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0.00s';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

export function getPassRate(run: ExecutionRun): number {
  if (!run.totalTests) return 0;
  return Math.round((run.passedTests / run.totalTests) * 100);
}

export function generateMarkdownReport(run: ExecutionRun): string {
  const passRate = getPassRate(run);
  const overallStatus =
    run.status === 'completed' && run.failedTests === 0 ? 'PASSED' : 'FAILED';
  const replayUrl = isTrustedBrowserbaseUrl(run.replayUrl) ? run.replayUrl : undefined;

  const lines: string[] = [
    `# Verity QA Execution Report`,
    ``,
    `- **Status:** ${overallStatus}`,
    `- **Repository:** ${run.repoFullName || 'Custom Suite'}`,
    `- **Target URL:** ${run.targetUrl}`,
    `- **Executed At:** ${new Date(run.startedAt).toLocaleString()}`,
    `- **Duration:** ${formatDuration(run.totalDurationMs)}`,
    `- **Pass Rate:** ${passRate}% (${run.passedTests}/${run.totalTests} passed, ${run.failedTests} failed)`,
  ];

  if (run.browserbaseSessionId) {
    lines.push(`- **Browserbase Session:** \`${run.browserbaseSessionId}\``);
  }
  if (replayUrl) {
    lines.push(`- **Session Replay:** [Open Browserbase Replay](${replayUrl})`);
  }

  lines.push(``, `## Summary`, ``);
  lines.push(`| Test Case | Category | Status | Duration | Summary |`);
  lines.push(`| --- | --- | --- | ---: | --- |`);

  for (const res of run.results) {
    const cleanTitle = res.title.replace(/\|/g, '\\|');
    const cleanCategory = (res.category || 'Functional').replace(/\|/g, '\\|');
    const cleanSummary = (res.summary || '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
    const badge =
      res.status === 'passed'
        ? 'PASS'
        : res.status === 'failed'
          ? 'FAIL'
          : res.status.toUpperCase();
    lines.push(
      `| ${cleanTitle} | ${cleanCategory} | ${badge} | ${formatDuration(res.durationMs)} | ${cleanSummary} |`
    );
  }

  lines.push(``, `## Detailed Step Logs`, ``);

  for (const res of run.results) {
    const statusLabel = res.status.toUpperCase();
    lines.push(`### [${statusLabel}] ${res.title}`);
    lines.push(`- **Category:** ${res.category || 'Functional'}`);
    lines.push(`- **Duration:** ${formatDuration(res.durationMs)}`);
    if (res.error) {
      lines.push(`- **Failure Reason:** ${res.error}`);
    }
    if (res.steps.length > 0) {
      lines.push(``);
      for (const step of res.steps) {
        const sBadge =
          step.status === 'passed'
            ? 'PASS'
            : step.status === 'failed'
              ? 'FAIL'
              : 'RUN';
        const detailPart = step.detail ? ` — ${step.detail}` : '';
        lines.push(
          `  ${step.stepIndex + 1}. **[${sBadge}]** \`${step.action}\` ${step.description}${detailPart} (${step.durationMs}ms)`
        );
      }
    }
    lines.push(``);
  }

  return lines.join('\n');
}

export function generateJUnitXmlReport(run: ExecutionRun): string {
  const suiteName = escapeXml(run.repoFullName || 'Verity QA Suite');
  const totalSeconds = (Math.max(run.totalDurationMs, 0) / 1000).toFixed(3);
  const timestamp = escapeXml(new Date(run.startedAt).toISOString());

  const testCasesXml = run.results
    .map((res: TestExecutionResult) => {
      const className = escapeXml(res.category || 'QA');
      const name = escapeXml(res.title);
      const time = (Math.max(res.durationMs, 0) / 1000).toFixed(3);

      const stepOut = res.steps
        .map(
          (s) =>
            `[${s.status.toUpperCase()}] Step ${s.stepIndex + 1} (${s.action}): ${s.description}${
              s.detail ? ` — ${s.detail}` : ''
            } (${s.durationMs}ms)`
        )
        .join('\n');

      const children: string[] = [];
      if (res.status === 'failed') {
        const msg = escapeXml(res.error || res.summary || 'Test case failed');
        children.push(`      <failure message="${msg}">${escapeXml(stepOut || res.summary)}</failure>`);
      } else if (res.status === 'pending') {
        children.push(`      <skipped message="Test was not executed" />`);
      }
      if (stepOut) {
        children.push(`      <system-out>${escapeXml(stepOut)}</system-out>`);
      }

      if (children.length === 0) {
        return `    <testcase classname="${className}" name="${name}" time="${time}" />`;
      }
      return [
        `    <testcase classname="${className}" name="${name}" time="${time}">`,
        ...children,
        `    </testcase>`,
      ].join('\n');
    })
    .join('\n');

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<testsuites name="${suiteName}" tests="${run.totalTests}" failures="${run.failedTests}" time="${totalSeconds}">`,
    `  <testsuite name="${suiteName}" tests="${run.totalTests}" failures="${run.failedTests}" time="${totalSeconds}" timestamp="${timestamp}">`,
    `    <properties>`,
    `      <property name="targetUrl" value="${escapeXml(run.targetUrl)}" />`,
    `      <property name="runId" value="${escapeXml(run.id)}" />`,
    ...(run.browserbaseSessionId
      ? [`      <property name="browserbaseSessionId" value="${escapeXml(run.browserbaseSessionId)}" />`]
      : []),
    `    </properties>`,
    testCasesXml,
    `  </testsuite>`,
    `</testsuites>`,
  ].join('\n');
}

export function generateJsonReport(
  run: ExecutionRun,
  options?: { includeScreenshots?: boolean }
): string {
  const includeScreenshots = options?.includeScreenshots ?? false;

  const sanitized: ExecutionRun = {
    ...run,
    results: run.results.map((r) => ({
      ...r,
      finalScreenshot: includeScreenshots ? r.finalScreenshot : undefined,
      steps: r.steps.map((s) => ({
        ...s,
        screenshot: includeScreenshots ? s.screenshot : undefined,
      })),
    })),
  };

  return JSON.stringify(
    {
      schemaVersion: '1.0',
      exportedAt: new Date().toISOString(),
      passRatePercent: getPassRate(run),
      run: sanitized,
    },
    null,
    2
  );
}

export function generateHtmlReport(
  run: ExecutionRun,
  options?: { includeScreenshots?: boolean }
): string {
  const includeScreenshots = options?.includeScreenshots ?? true;
  const passRate = getPassRate(run);
  const allPassed = run.status === 'completed' && run.failedTests === 0;
  const safeTargetUrl = isSafeHttpUrl(run.targetUrl) ? run.targetUrl : '';
  const safeReplayUrl = isTrustedBrowserbaseUrl(run.replayUrl) ? run.replayUrl : '';

  const testBlocks = run.results
    .map((res, idx) => {
      const statusClass =
        res.status === 'passed'
          ? 'status-pass'
          : res.status === 'failed'
            ? 'status-fail'
            : 'status-neutral';
      const statusText =
        res.status === 'passed'
          ? 'Passed'
          : res.status === 'failed'
            ? 'Failed'
            : res.status === 'running'
              ? 'Running'
              : 'Pending';

      const stepsHtml =
        res.steps.length > 0
          ? `
            <table class="steps-table">
              <thead>
                <tr>
                  <th style="width: 36px;">#</th>
                  <th style="width: 120px;">Action</th>
                  <th>Step Description &amp; Output</th>
                  <th style="width: 80px;">Status</th>
                  <th style="width: 80px; text-align: right;">Time</th>
                </tr>
              </thead>
              <tbody>
                ${res.steps
                  .map((step) => {
                    const stClass =
                      step.status === 'passed'
                        ? 'step-pass'
                        : step.status === 'failed'
                          ? 'step-fail'
                          : 'step-neutral';
                    return `
                      <tr>
                        <td class="mono muted">${step.stepIndex + 1}</td>
                        <td class="mono">${escapeHtml(step.action)}</td>
                        <td>
                          <div class="step-desc">${escapeHtml(step.description)}</div>
                          ${
                            step.detail
                              ? `<div class="step-detail ${step.status === 'failed' ? 'text-fail' : ''}">${escapeHtml(step.detail)}</div>`
                              : ''
                          }
                        </td>
                        <td><span class="step-badge ${stClass}">${escapeHtml(step.status.toUpperCase())}</span></td>
                        <td class="mono muted" style="text-align: right;">${step.durationMs}ms</td>
                      </tr>
                    `;
                  })
                  .join('')}
              </tbody>
            </table>
          `
          : `<p class="muted" style="font-size: 12px; margin-top: 8px;">No individual step logs captured for this test.</p>`;

      const shotToShow =
        includeScreenshots
          ? (isSafeScreenshotDataUri(res.finalScreenshot)
              ? res.finalScreenshot
              : [...res.steps]
                  .reverse()
                  .find((s) => isSafeScreenshotDataUri(s.screenshot))?.screenshot)
          : undefined;

      const screenshotHtml = shotToShow
        ? `
          <div class="shot-wrap">
            <div class="shot-label">Captured Browser Viewport</div>
            <img src="${shotToShow}" alt="${escapeHtml(res.title)} screenshot" class="shot-img" />
          </div>
        `
        : '';

      return `
        <article class="test-card">
          <div class="test-header">
            <div>
              <div class="test-title-row">
                <span class="mono muted">#${idx + 1}</span>
                <h3>${escapeHtml(res.title)}</h3>
                <span class="category">${escapeHtml(res.category || 'Functional')}</span>
              </div>
              <p class="test-summary ${res.status === 'failed' ? 'text-fail' : ''}">${escapeHtml(res.summary || '')}</p>
            </div>
            <div class="test-meta">
              <span class="status-pill ${statusClass}">${statusText}</span>
              <span class="mono muted">${formatDuration(res.durationMs)}</span>
            </div>
          </div>
          ${
            res.error
              ? `<div class="error-box"><strong>Failure Details:</strong> ${escapeHtml(res.error)}</div>`
              : ''
          }
          ${stepsHtml}
          ${screenshotHtml}
        </article>
      `;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Verity QA Report — ${escapeHtml(run.repoFullName || 'Custom Suite')}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 36px 24px 56px;
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #faf9f5;
      color: #141413;
      line-height: 1.55;
    }
    .container { max-width: 980px; margin: 0 auto; }
    .mono { font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    .muted { color: #6c6a64; }
    .text-fail { color: #9b2c2c; }
    .header-card {
      background: #efe9de;
      border: 1px solid #e6dfd8;
      border-radius: 12px;
      padding: 26px 30px;
      margin-bottom: 24px;
    }
    .brand-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      flex-wrap: wrap;
      margin-bottom: 14px;
    }
    .brand {
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: #d97757;
    }
    h1 {
      margin: 0 0 8px;
      font-family: "Cormorant Garamond", Georgia, "Times New Roman", serif;
      font-size: 32px;
      font-weight: 500;
      letter-spacing: -0.02em;
      line-height: 1.15;
      color: #141413;
    }
    .meta-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 20px;
      font-size: 12px;
      color: #3d3d3a;
      margin-top: 8px;
    }
    .meta-grid a { color: #d97757; text-decoration: none; font-weight: 500; }
    .meta-grid a:hover { color: #c16041; text-decoration: underline; }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 16px;
      margin-top: 20px;
      padding-top: 18px;
      border-top: 1px solid #e6dfd8;
    }
    .kpi-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #6c6a64; }
    .kpi-val { font-size: 20px; font-weight: 500; margin-top: 3px; color: #141413; }
    .kpi-pass { color: #235c36; }
    .kpi-fail { color: #9b2c2c; }
    .progress-track {
      height: 8px;
      border-radius: 999px;
      background: #f3d4d4;
      overflow: hidden;
      margin-top: 16px;
    }
    .progress-fill {
      height: 100%;
      background: #5db872;
      width: ${passRate}%;
    }
    .status-pill {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 500;
    }
    .status-pass { background: #eef8f0; color: #235c36; border: 1px solid #c2e4ca; }
    .status-fail { background: #fdf2f2; color: #9b2c2c; border: 1px solid #f0c8c8; }
    .status-neutral { background: #f5f0e8; color: #3d3d3a; border: 1px solid #e6dfd8; }
    .section-heading {
      font-size: 12px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #6c6a64;
      margin: 26px 0 12px;
    }
    .test-card {
      background: #f5f0e8;
      border: 1px solid #e6dfd8;
      border-radius: 12px;
      padding: 20px 24px;
      margin-bottom: 16px;
      page-break-inside: avoid;
    }
    .test-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      flex-wrap: wrap;
    }
    .test-title-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .test-title-row h3 { margin: 0; font-size: 15px; font-weight: 600; color: #141413; }
    .category {
      font-size: 11px;
      font-weight: 500;
      color: #3d3d3a;
      background: #efe9de;
      border: 1px solid #e6dfd8;
      padding: 2px 8px;
      border-radius: 6px;
    }
    .test-summary { margin: 6px 0 0; font-size: 13px; color: #3d3d3a; }
    .test-meta { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }
    .error-box {
      margin-top: 12px;
      padding: 10px 14px;
      border-radius: 8px;
      background: #fdf2f2;
      border: 1px solid #f0c8c8;
      color: #9b2c2c;
      font-size: 12px;
      font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
      word-break: break-word;
    }
    .steps-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 14px;
      font-size: 12px;
      background: #faf9f5;
      border: 1px solid #e6dfd8;
      border-radius: 8px;
      overflow: hidden;
    }
    .steps-table th {
      text-align: left;
      padding: 8px 10px;
      background: #efe9de;
      border-bottom: 1px solid #e6dfd8;
      color: #6c6a64;
      font-weight: 500;
    }
    .steps-table td {
      padding: 8px 10px;
      border-bottom: 1px solid #ebe6df;
      vertical-align: top;
    }
    .step-desc { color: #141413; font-weight: 500; }
    .step-detail { color: #6c6a64; font-size: 11px; margin-top: 2px; font-family: "JetBrains Mono", ui-monospace, monospace; word-break: break-word; }
    .step-badge {
      display: inline-block;
      padding: 2px 6px;
      border-radius: 5px;
      font-size: 10px;
      font-weight: 600;
      font-family: "JetBrains Mono", ui-monospace, monospace;
    }
    .step-pass { background: #eef8f0; color: #235c36; }
    .step-fail { background: #fdf2f2; color: #9b2c2c; }
    .step-neutral { background: #efe9de; color: #3d3d3a; }
    .shot-wrap {
      margin-top: 14px;
      border: 1px solid #2e2c28;
      border-radius: 12px;
      overflow: hidden;
      background: #181715;
    }
    .shot-label {
      padding: 7px 14px;
      font-size: 11px;
      color: #a09d96;
      background: #1f1e1b;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      font-weight: 500;
    }
    .shot-img {
      display: block;
      width: 100%;
      max-height: 360px;
      object-fit: contain;
    }
    .footer {
      margin-top: 28px;
      text-align: center;
      font-size: 11px;
      color: #8e8b82;
    }
    @media (max-width: 680px) {
      .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media print {
      body { background: #faf9f5; padding: 0; }
      .header-card, .test-card { border-color: #d8d0c5; box-shadow: none; }
    }
  </style>
</head>
<body>
  <div class="container">
    <header class="header-card">
      <div class="brand-row">
        <div class="brand">Verity QA · Automated Browser Test Report</div>
        <span class="status-pill ${allPassed ? 'status-pass' : 'status-fail'}">
          ${allPassed ? 'All Tests Passed' : 'Failed / Needs Attention'}
        </span>
      </div>
      <h1>${escapeHtml(run.repoFullName || 'Custom Suite')}</h1>
      <div class="meta-grid">
        <span><strong>Target:</strong> ${
          safeTargetUrl
            ? `<a href="${escapeHtml(safeTargetUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(safeTargetUrl)}</a>`
            : escapeHtml(run.targetUrl)
        }</span>
        <span><strong>Executed:</strong> ${escapeHtml(new Date(run.startedAt).toLocaleString())}</span>
        <span class="mono"><strong>Run ID:</strong> ${escapeHtml(run.id)}</span>
        ${
          run.browserbaseSessionId
            ? `<span class="mono"><strong>Session:</strong> ${escapeHtml(run.browserbaseSessionId)}</span>`
            : ''
        }
        ${
          safeReplayUrl
            ? `<span><a href="${escapeHtml(safeReplayUrl)}" target="_blank" rel="noopener noreferrer">Open Browserbase Replay ↗</a></span>`
            : ''
        }
      </div>

      <div class="kpi-grid">
        <div>
          <div class="kpi-label">Pass Rate</div>
          <div class="kpi-val mono ${allPassed ? 'kpi-pass' : 'kpi-fail'}">${passRate}%</div>
        </div>
        <div>
          <div class="kpi-label">Total Tests</div>
          <div class="kpi-val mono">${run.totalTests}</div>
        </div>
        <div>
          <div class="kpi-label">Passed</div>
          <div class="kpi-val mono kpi-pass">${run.passedTests}</div>
        </div>
        <div>
          <div class="kpi-label">Failed</div>
          <div class="kpi-val mono ${run.failedTests > 0 ? 'kpi-fail' : ''}">${run.failedTests}</div>
        </div>
        <div>
          <div class="kpi-label">Duration</div>
          <div class="kpi-val mono">${formatDuration(run.totalDurationMs)}</div>
        </div>
      </div>

      <div class="progress-track">
        <div class="progress-fill"></div>
      </div>
    </header>

    <div class="section-heading">Test Execution Breakdown (${run.results.length})</div>
    ${testBlocks}

    <footer class="footer">
      Generated by Verity QA on ${escapeHtml(new Date().toLocaleString())}
    </footer>
  </div>
</body>
</html>`;
}

export function generateHistoryCsv(runs: ExecutionRun[]): string {
  const headers = [
    'Run ID',
    'Repository',
    'Target URL',
    'Status',
    'Total Tests',
    'Passed',
    'Failed',
    'Pass Rate (%)',
    'Duration (s)',
    'Executed At',
    'Browserbase Session ID',
    'Replay URL',
  ];

  const rows = runs.map((run) => [
    run.id,
    run.repoFullName || 'Custom Suite',
    run.targetUrl,
    run.failedTests === 0 && run.status === 'completed' ? 'Passed' : 'Failed',
    run.totalTests,
    run.passedTests,
    run.failedTests,
    getPassRate(run),
    (Math.max(run.totalDurationMs, 0) / 1000).toFixed(2),
    new Date(run.startedAt).toISOString(),
    run.browserbaseSessionId || '',
    isTrustedBrowserbaseUrl(run.replayUrl) ? run.replayUrl || '' : '',
  ]);

  return [headers, ...rows]
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
    .join('\r\n');
}

export function downloadTextFile(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Prints an HTML report via a hidden iframe (avoids window.open / popup blockers inside iframes).
 */
export function printHtmlReport(html: string): void {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  };

  iframe.onload = () => {
    try {
      const win = iframe.contentWindow;
      if (!win) {
        cleanup();
        return;
      }
      win.addEventListener('afterprint', cleanup, { once: true });
      win.focus();
      win.print();
      setTimeout(cleanup, 60_000);
    } catch {
      cleanup();
    }
  };

  iframe.srcdoc = html;
  document.body.appendChild(iframe);
}
