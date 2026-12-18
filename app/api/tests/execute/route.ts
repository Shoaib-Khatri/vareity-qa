import { NextRequest, NextResponse } from 'next/server';
import { chromium, type Browser, type Page } from 'playwright-core';
import { requireAuth, resolveUserBrowserbaseCreds } from '@/lib/auth';
import { getDbModels } from '@/lib/models';
import {
  isTrustedBrowserbaseUrl,
  validateExternalTargetUrl,
} from '@/lib/security';
import { parsePlaywrightScriptToSteps } from '@/lib/playwright-script';
import type { StepExecutionLog, TestCase, TestExecutionResult, TestStep } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 300;

interface ExecutePayload {
  runId?: string;
  repoFullName?: string;
  targetUrl?: string;
  tests?: TestCase[];
  viewportWidth?: number;
  viewportHeight?: number;
  stepTimeoutMs?: number;
  captureStepScreenshots?: boolean;
}

function resolveStepUrl(baseUrl: string, stepPathOrUrl: string): string {
  const trimmed = stepPathOrUrl.trim();
  if (!trimmed || trimmed === '/') {
    return baseUrl;
  }
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    const validated = validateExternalTargetUrl(trimmed);
    if (!validated.valid) {
      throw new Error(validated.error);
    }
    return validated.url;
  }
  const resolved = new URL(trimmed, baseUrl).toString();
  const validated = validateExternalTargetUrl(resolved);
  if (!validated.valid) {
    throw new Error(validated.error);
  }
  return validated.url;
}

async function capturePageFrame(page: Page): Promise<string | undefined> {
  try {
    const buffer = await page.screenshot({
      type: 'jpeg',
      quality: 60,
      fullPage: false,
      timeout: 5000,
    });
    return `data:image/jpeg;base64,${buffer.toString('base64')}`;
  } catch {
    return undefined;
  }
}

async function runSingleStep(
  page: Page,
  step: TestStep,
  baseUrl: string,
  timeout: number
): Promise<string> {
  switch (step.action) {
    case 'goto': {
      const destination = resolveStepUrl(baseUrl, step.value || '/');
      const response = await page.goto(destination, {
        waitUntil: 'domcontentloaded',
        timeout: Math.max(timeout, 20000),
      });
      const status = response?.status();
      if (status && status >= 400) {
        throw new Error(`Page responded with HTTP ${status} for ${destination}`);
      }
      return `Loaded ${page.url()} (HTTP ${status ?? 200})`;
    }

    case 'click': {
      if (!step.selector) throw new Error('Click step requires a selector.');
      const loc = page.locator(step.selector).first();
      await loc.waitFor({ state: 'visible', timeout });
      await loc.click({ timeout });
      return `Clicked "${step.selector}"`;
    }

    case 'fill': {
      if (!step.selector) throw new Error('Fill step requires a selector.');
      const loc = page.locator(step.selector).first();
      await loc.waitFor({ state: 'visible', timeout });
      await loc.fill(step.value ?? '', { timeout });
      return `Entered value into "${step.selector}"`;
    }

    case 'press': {
      const key = step.value || 'Enter';
      if (step.selector) {
        const loc = page.locator(step.selector).first();
        await loc.waitFor({ state: 'visible', timeout });
        await loc.press(key, { timeout });
        return `Pressed "${key}" on "${step.selector}"`;
      }
      await page.keyboard.press(key);
      return `Pressed keyboard key "${key}"`;
    }

    case 'waitForSelector': {
      if (!step.selector) throw new Error('waitForSelector step requires a selector.');
      await page.waitForSelector(step.selector, { state: 'visible', timeout });
      return `Element "${step.selector}" became visible`;
    }

    case 'waitForTimeout': {
      const ms = Math.min(Math.max(Number(step.value) || 1000, 100), 8000);
      await page.waitForTimeout(ms);
      return `Waited ${ms}ms`;
    }

    case 'assertVisible': {
      if (!step.selector) throw new Error('assertVisible step requires a selector.');
      const loc = page.locator(step.selector).first();
      await loc.waitFor({ state: 'visible', timeout });
      const visible = await loc.isVisible();
      if (!visible) {
        throw new Error(`Expected "${step.selector}" to be visible, but it was hidden.`);
      }
      return `Verified "${step.selector}" is visible`;
    }

    case 'assertText': {
      const selector = step.selector || 'body';
      const expected = (step.value || '').trim();
      const loc = page.locator(selector).first();
      await loc.waitFor({ state: 'visible', timeout });
      const actualText = (await loc.innerText({ timeout })).trim();
      if (expected && !actualText.toLowerCase().includes(expected.toLowerCase())) {
        const snippet = actualText.slice(0, 140).replace(/\s+/g, ' ');
        throw new Error(
          `Expected "${selector}" to contain "${expected}", but got "${snippet}${actualText.length > 140 ? '...' : ''}".`
        );
      }
      return `Verified "${selector}" contains "${expected || 'text content'}"`;
    }

    case 'assertTitle': {
      const expected = (step.value || '').trim();
      const actualTitle = await page.title();
      if (expected && !actualTitle.toLowerCase().includes(expected.toLowerCase())) {
        throw new Error(`Expected page title to match "${expected}", but received "${actualTitle}".`);
      }
      return `Verified page title "${actualTitle}"`;
    }

    case 'assertUrl': {
      const expected = (step.value || '').trim();
      const currentUrl = page.url();
      if (expected && !currentUrl.toLowerCase().includes(expected.toLowerCase())) {
        throw new Error(`Expected URL to contain "${expected}", but current URL is "${currentUrl}".`);
      }
      return `Verified URL "${currentUrl}"`;
    }

    case 'screenshot': {
      return `Captured browser viewport frame at ${page.url()}`;
    }

    default:
      throw new Error(`Unsupported Playwright action: ${String(step.action)}`);
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, { isMutation: true });
  if (!auth.ok) return auth.response;

  const userId = auth.ctx.user.id;
  const { apiKey, projectId } = await resolveUserBrowserbaseCreds(auth.ctx.user, req);

  if (!apiKey || !projectId) {
    return NextResponse.json(
      {
        error:
          'Browserbase API Key and Project ID are required to run tests in cloud browsers. Add them in the Settings tab.',
        code: 'MISSING_BROWSERBASE_CONFIG',
      },
      { status: 400 }
    );
  }

  let payload: ExecutePayload;
  try {
    payload = (await req.json()) as ExecutePayload;
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const targetValidation = validateExternalTargetUrl(payload.targetUrl || '');
  if (!targetValidation.valid) {
    return NextResponse.json({ error: targetValidation.error }, { status: 400 });
  }

  const tests = Array.isArray(payload.tests) ? payload.tests.slice(0, 25) : [];
  if (tests.length === 0) {
    return NextResponse.json(
      { error: 'Select at least one test case to execute.' },
      { status: 400 }
    );
  }

  const viewportWidth = Math.min(Math.max(Number(payload.viewportWidth) || 1280, 360), 1920);
  const viewportHeight = Math.min(Math.max(Number(payload.viewportHeight) || 800, 480), 1200);
  const stepTimeoutMs = Math.min(Math.max(Number(payload.stepTimeoutMs) || 12000, 3000), 30000);
  const captureStepScreenshots = payload.captureStepScreenshots !== false;
  const baseUrl = targetValidation.url;

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const sendEvent = (event: string, data: Record<string, unknown>) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          // Stream closed by client
        }
      };

      let browser: Browser | null = null;
      let sessionId = '';
      let replayUrl = '';
      let liveViewUrl: string | undefined;
      const runId = (payload.runId || `run-${Date.now()}`).slice(0, 120);
      const repoFullName = (payload.repoFullName || 'Custom Suite').slice(0, 255);
      const runStarted = Date.now();
      let passedTests = 0;
      let failedTests = 0;
      const persistedResults: TestExecutionResult[] = tests.map((tc) => ({
        testId: tc.id,
        title: tc.title,
        category: tc.category,
        status: 'pending',
        durationMs: 0,
        summary: 'Queued for Browserbase execution',
        steps: [],
      }));

      const persistRun = async (finalStatus: 'completed' | 'failed') => {
        try {
          const { ExecutionRunRecord } = await getDbModels();
          await ExecutionRunRecord.upsert({
            id: runId,
            userId,
            repoFullName,
            targetUrl: baseUrl,
            status: finalStatus,
            browserbaseSessionId: sessionId || null,
            liveViewUrl: liveViewUrl || null,
            replayUrl: replayUrl || null,
            recordingAvailable: Boolean(sessionId),
            totalTests: tests.length,
            passedTests,
            failedTests,
            totalDurationMs: Date.now() - runStarted,
            resultsJson: persistedResults,
            startedAt: new Date(runStarted),
            finishedAt: new Date(),
          });
        } catch {
          // Non-fatal DB sync error at end of stream
        }
      };

      try {
        // 1. Provision real Browserbase cloud browser session with recording enabled
        sendEvent('status', { message: 'Provisioning Browserbase cloud browser session...' });

        const sessionRes = await fetch('https://api.browserbase.com/v1/sessions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-BB-API-Key': apiKey,
          },
          body: JSON.stringify({
            projectId,
            browserSettings: {
              recordSession: true,
              logSession: true,
              viewport: {
                width: viewportWidth,
                height: viewportHeight,
              },
            },
          }),
          cache: 'no-store',
        });

        if (!sessionRes.ok) {
          const errText = await sessionRes.text();
          let errMsg = `Browserbase session creation failed (HTTP ${sessionRes.status}).`;
          try {
            const errJson = JSON.parse(errText) as { message?: string; error?: string };
            if (errJson.message || errJson.error) {
              errMsg = errJson.message || errJson.error || errMsg;
            }
          } catch {
            // Keep default error message
          }
          sendEvent('run_error', { error: errMsg });
          controller.close();
          return;
        }

        const session = (await sessionRes.json()) as {
          id: string;
          connectUrl?: string;
        };
        sessionId = session.id;
        const connectUrl =
          session.connectUrl ||
          `wss://connect.browserbase.com?apiKey=${encodeURIComponent(apiKey)}&sessionId=${encodeURIComponent(sessionId)}`;

        // 2. Fetch live debug view URL for real-time visual preview
        try {
          const debugRes = await fetch(
            `https://api.browserbase.com/v1/sessions/${encodeURIComponent(sessionId)}/debug`,
            {
              headers: { 'X-BB-API-Key': apiKey },
              cache: 'no-store',
            }
          );
          if (debugRes.ok) {
            const debugData = (await debugRes.json()) as {
              debuggerFullscreenUrl?: string;
              debuggerUrl?: string;
            };
            const candidate = debugData.debuggerFullscreenUrl || debugData.debuggerUrl;
            if (isTrustedBrowserbaseUrl(candidate)) {
              liveViewUrl = candidate;
            }
          }
        } catch {
          // Optional live view URL
        }

        replayUrl = `https://www.browserbase.com/sessions/${encodeURIComponent(sessionId)}`;

        sendEvent('session_created', {
          runId,
          sessionId,
          liveViewUrl,
          replayUrl,
        });

        // 3. Connect Playwright to Browserbase cloud Chromium via CDP
        sendEvent('status', { message: 'Connecting Playwright runner over CDP to cloud browser...' });
        browser = await chromium.connectOverCDP(connectUrl, { timeout: 30000 });
        const context = browser.contexts()[0] || (await browser.newContext({
          viewport: { width: viewportWidth, height: viewportHeight },
        }));
        const page = context.pages()[0] || (await context.newPage());
        await page.setViewportSize({ width: viewportWidth, height: viewportHeight });
        page.setDefaultTimeout(stepTimeoutMs);

        // 4. Execute each selected test case sequentially and stream logs
        for (const testCase of tests) {
          const testStarted = Date.now();
          sendEvent('test_start', {
            testId: testCase.id,
            title: testCase.title,
            category: testCase.category,
          });

          const stepsToRun: TestStep[] =
            testCase.steps && testCase.steps.length > 0
              ? testCase.steps
              : parsePlaywrightScriptToSteps(testCase.playwrightScript, testCase.targetPath);

          let testPassed = true;
          let failureReason = '';
          let lastScreenshot: string | undefined;
          const recordedSteps: StepExecutionLog[] = [];

          for (let i = 0; i < stepsToRun.length; i++) {
            const step = stepsToRun[i];
            const stepStarted = Date.now();

            sendEvent('step_log', {
              testId: testCase.id,
              stepIndex: i,
              action: step.action,
              description: step.description,
              status: 'running',
              durationMs: 0,
              timestamp: new Date().toISOString(),
            });

            try {
              const detail = await runSingleStep(page, step, baseUrl, stepTimeoutMs);
              const durationMs = Date.now() - stepStarted;
              let screenshot: string | undefined;
              if (captureStepScreenshots || step.action === 'screenshot' || i === stepsToRun.length - 1) {
                screenshot = await capturePageFrame(page);
                if (screenshot) lastScreenshot = screenshot;
              }

              const nowIso = new Date().toISOString();
              recordedSteps.push({
                stepIndex: i,
                action: step.action,
                description: step.description,
                status: 'passed',
                durationMs,
                detail,
                timestamp: nowIso,
              });

              sendEvent('step_log', {
                testId: testCase.id,
                stepIndex: i,
                action: step.action,
                description: step.description,
                status: 'passed',
                durationMs,
                detail,
                screenshot,
                timestamp: nowIso,
              });
            } catch (stepErr) {
              const durationMs = Date.now() - stepStarted;
              const rawMsg = stepErr instanceof Error ? stepErr.message : 'Step execution failed.';
              const cleanMsg = rawMsg.split('\n')[0].slice(0, 260);
              const failureShot = await capturePageFrame(page);
              if (failureShot) lastScreenshot = failureShot;

              testPassed = false;
              failureReason = `Step ${i + 1} (${step.action}): ${cleanMsg}`;

              const nowIso = new Date().toISOString();
              recordedSteps.push({
                stepIndex: i,
                action: step.action,
                description: step.description,
                status: 'failed',
                durationMs,
                detail: cleanMsg,
                timestamp: nowIso,
              });

              sendEvent('step_log', {
                testId: testCase.id,
                stepIndex: i,
                action: step.action,
                description: step.description,
                status: 'failed',
                durationMs,
                detail: cleanMsg,
                screenshot: failureShot,
                timestamp: nowIso,
              });
              break;
            }
          }

          const testDurationMs = Date.now() - testStarted;
          const resultIdx = persistedResults.findIndex((r) => r.testId === testCase.id);
          if (testPassed) {
            passedTests += 1;
            const summary = `All ${stepsToRun.length} Playwright steps passed in ${(testDurationMs / 1000).toFixed(2)}s.`;
            if (resultIdx >= 0) {
              persistedResults[resultIdx] = {
                ...persistedResults[resultIdx],
                status: 'passed',
                durationMs: testDurationMs,
                summary,
                steps: recordedSteps,
              };
            }
            sendEvent('test_complete', {
              testId: testCase.id,
              status: 'passed',
              durationMs: testDurationMs,
              summary,
              finalScreenshot: lastScreenshot,
            });
          } else {
            failedTests += 1;
            if (resultIdx >= 0) {
              persistedResults[resultIdx] = {
                ...persistedResults[resultIdx],
                status: 'failed',
                durationMs: testDurationMs,
                summary: failureReason,
                error: failureReason,
                steps: recordedSteps,
              };
            }
            sendEvent('test_complete', {
              testId: testCase.id,
              status: 'failed',
              durationMs: testDurationMs,
              summary: failureReason,
              error: failureReason,
              finalScreenshot: lastScreenshot,
            });
          }
        }

        await persistRun('completed');

        sendEvent('run_complete', {
          runId,
          sessionId,
          replayUrl,
          totalTests: tests.length,
          passedTests,
          failedTests,
          totalDurationMs: Date.now() - runStarted,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Cloud browser execution failed.';
        await persistRun('failed');
        sendEvent('run_error', { error: message, sessionId });
      } finally {
        if (browser) {
          try {
            await browser.close();
          } catch {
            // Ignore close error
          }
        }
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
