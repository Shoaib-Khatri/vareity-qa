import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { createStructuredInteraction, formatGeminiError } from '@/lib/gemini';
import type { StepErrorAnalysis, StepExecutionLog, TestCase } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 60;

interface AnalyzeErrorRequestBody {
  testTitle?: string;
  targetUrl?: string;
  repoFullName?: string;
  testCase?: TestCase | null;
  failedStep?: StepExecutionLog;
  allStepLogs?: Array<{
    stepIndex: number;
    action: string;
    description: string;
    status: string;
    durationMs: number;
    detail?: string;
  }>;
  screenshot?: string;
}

interface RawAnalysisResponse {
  failureCategory: StepErrorAnalysis['failureCategory'];
  rootCause: string;
  details: string[];
  suggestedFix: string;
  fixPrompt: string;
}

const VALID_CATEGORIES = new Set<StepErrorAnalysis['failureCategory']>([
  'Selector Issue',
  'Timing / Wait',
  'Navigation / Redirect',
  'Assertion Mismatch',
  'Application Bug',
  'Environment / Network',
]);

function extractBase64Image(dataUrl?: string): { mimeType: string; data: string } | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) return null;
  const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  const data = match[2].replace(/\s+/g, '');
  if (!data || data.length > 1_500_000) return null;
  return { mimeType, data };
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, { isMutation: true });
  if (!auth.ok) return auth.response;

  try {
    const body = (await req.json()) as AnalyzeErrorRequestBody;
    const failedStep = body.failedStep;

    if (!failedStep || typeof failedStep.stepIndex !== 'number') {
      return NextResponse.json(
        { error: 'A valid failed step is required for analysis.' },
        { status: 400 }
      );
    }

    const testTitle = (body.testCase?.title || body.testTitle || 'Untitled Test').slice(0, 255);
    const targetUrl = (body.targetUrl || '').trim();
    const repoFullName = (body.repoFullName || body.testCase?.repoFullName || '').trim();

    const stepTrace = (body.allStepLogs || []).slice(0, 25).map((s) => ({
      stepNumber: s.stepIndex + 1,
      action: s.action,
      description: s.description,
      status: s.status,
      durationMs: s.durationMs,
      detail: s.detail || '',
    }));

    const plannedStep = body.testCase?.steps?.[failedStep.stepIndex];

    const promptLines = [
      repoFullName ? `Repository: ${repoFullName}` : '',
      targetUrl ? `Target Application URL: ${targetUrl}` : '',
      `Test Case Title: ${testTitle}`,
      body.testCase?.description ? `Test Description: ${body.testCase.description}` : '',
      body.testCase?.targetPath ? `Test Target Path: ${body.testCase.targetPath}` : '',
      '',
      `Failed Step (Step ${failedStep.stepIndex + 1}):`,
      JSON.stringify(
        {
          stepNumber: failedStep.stepIndex + 1,
          action: failedStep.action,
          description: failedStep.description,
          durationMs: failedStep.durationMs,
          errorDetail: failedStep.detail || 'Step failed without detailed error message.',
          configuredStep: plannedStep
            ? {
                action: plannedStep.action,
                selector: plannedStep.selector,
                value: plannedStep.value,
                description: plannedStep.description,
              }
            : null,
        },
        null,
        2
      ),
      '',
      'Execution Step Trace:',
      JSON.stringify(stepTrace, null, 2),
      body.testCase?.steps?.length
        ? `\nFull Configured Test Steps:\n${JSON.stringify(
            body.testCase.steps.map((s, i) => ({
              stepNumber: i + 1,
              action: s.action,
              selector: s.selector,
              value: s.value,
              description: s.description,
            })),
            null,
            2
          )}`
        : '',
      '',
      'Analyze why this step failed and produce an actionable fix instruction to repair or harden this Playwright test case.',
    ]
      .filter(Boolean)
      .join('\n');

    const imagePart = extractBase64Image(body.screenshot || failedStep.screenshot);

    const systemInstruction = `You are a Principal QA Automation Engineer specializing in debugging Playwright cloud browser failures.
Given a failed test step, its error message, the execution trace, the configured test case, and (when provided) a browser screenshot:
1. Identify the exact likely root cause concisely in plain English (1-2 sentences).
2. Classify the failure into one of: "Selector Issue", "Timing / Wait", "Navigation / Redirect", "Assertion Mismatch", "Application Bug", or "Environment / Network".
3. Provide 2-4 crisp, concrete diagnostic findings referencing exact step numbers, selectors, URLs, or screenshot observations.
4. Provide a concise "suggestedFix" explaining what should be changed in the test case.
5. Provide a concrete, self-contained "fixPrompt" (1-3 sentences) written as an edit instruction for an AI test editor that can only use these Playwright step actions: goto, click, fill, press, waitForSelector, waitForTimeout, assertVisible, assertText, assertTitle, assertUrl, screenshot. Make sure the fixPrompt specifies exact resilient selectors, wait conditions, or updated assertions for Step ${failedStep.stepIndex + 1} (and any dependent steps).`;

    const schema = {
      type: 'object',
      properties: {
        failureCategory: {
          type: 'string',
          enum: [
            'Selector Issue',
            'Timing / Wait',
            'Navigation / Redirect',
            'Assertion Mismatch',
            'Application Bug',
            'Environment / Network',
          ],
        },
        rootCause: { type: 'string' },
        details: {
          type: 'array',
          items: { type: 'string' },
        },
        suggestedFix: { type: 'string' },
        fixPrompt: { type: 'string' },
      },
      required: ['failureCategory', 'rootCause', 'details', 'suggestedFix', 'fixPrompt'],
    };

    const multimodalInput = imagePart
      ? [
          {
            type: 'image' as const,
            mime_type: imagePart.mimeType,
            data: imagePart.data,
          },
          {
            type: 'text' as const,
            text: `${promptLines}\n\nNote: A screenshot captured from the cloud browser around the time of failure is attached. Inspect the visible UI, URL/page state, form elements, headings, and error messages when diagnosing the failure.`,
          },
        ]
      : promptLines;

    let interaction;
    try {
      interaction = await createStructuredInteraction({
        input: multimodalInput,
        systemInstruction,
        schema,
        thinkingLevel: 'low',
        timeoutMs: 25_000,
      });
    } catch (multimodalErr) {
      // If a multimodal image payload caused a client/format rejection, retry text-only
      if (imagePart) {
        interaction = await createStructuredInteraction({
          input: promptLines,
          systemInstruction,
          schema,
          thinkingLevel: 'low',
          timeoutMs: 25_000,
        });
      } else {
        throw multimodalErr;
      }
    }

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return NextResponse.json(
        { error: 'AI did not return a failure analysis. Please try again.' },
        { status: 502 }
      );
    }

    const cleanedJson = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    let parsed: RawAnalysisResponse;
    try {
      parsed = JSON.parse(cleanedJson) as RawAnalysisResponse;
    } catch {
      return NextResponse.json(
        { error: 'AI returned an unexpected analysis format. Please try again.' },
        { status: 502 }
      );
    }

    const analysis: StepErrorAnalysis = {
      failureCategory: VALID_CATEGORIES.has(parsed.failureCategory)
        ? parsed.failureCategory
        : 'Selector Issue',
      rootCause:
        parsed.rootCause?.trim() ||
        'The step failed because the expected page state or element did not match within the timeout.',
      details: Array.isArray(parsed.details)
        ? parsed.details
            .map((d) => String(d).trim())
            .filter(Boolean)
            .slice(0, 5)
        : [],
      suggestedFix:
        parsed.suggestedFix?.trim() ||
        'Update the failing step selector or wait condition to match the rendered application UI.',
      fixPrompt:
        parsed.fixPrompt?.trim() ||
        `Fix step ${failedStep.stepIndex + 1} (${failedStep.action}: ${failedStep.description}) which failed with "${failedStep.detail || 'timeout'}" by using more resilient selectors and wait conditions.`,
      analyzedAt: new Date().toISOString(),
    };

    return NextResponse.json({ analysis });
  } catch (err) {
    const { message, status } = formatGeminiError(
      err,
      'Failed to analyze step error with AI.'
    );
    return NextResponse.json({ error: message }, { status });
  }
}
