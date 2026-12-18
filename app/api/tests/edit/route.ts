import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { createStructuredInteraction, formatGeminiError } from '@/lib/gemini';
import { getDbModels } from '@/lib/models';
import { stepsToPlaywrightScript } from '@/lib/playwright-script';
import type {
  PlaywrightStepAction,
  TestCase,
  TestPriority,
  TestStep,
} from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 60;

const ALLOWED_ACTIONS = new Set<PlaywrightStepAction>([
  'goto',
  'click',
  'fill',
  'press',
  'waitForSelector',
  'waitForTimeout',
  'assertVisible',
  'assertText',
  'assertTitle',
  'assertUrl',
  'screenshot',
]);

interface EditedTestRaw {
  title: string;
  category: string;
  priority: TestPriority;
  description: string;
  targetPath: string;
  sourceFiles: string[];
  changeSummary: string;
  steps: Array<{
    action: string;
    selector?: string;
    value?: string;
    description: string;
  }>;
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, { isMutation: true });
  if (!auth.ok) return auth.response;

  try {
    const body = (await req.json()) as {
      testCase?: TestCase;
      prompt?: string;
      repoFullName?: string;
      targetUrl?: string;
      discoveredRoutes?: string[];
      persist?: boolean;
    };

    const currentTest = body.testCase;
    const instruction = (body.prompt || '').trim().slice(0, 1200);

    if (!currentTest || !currentTest.id || !currentTest.title) {
      return NextResponse.json(
        { error: 'A valid target test case is required.' },
        { status: 400 }
      );
    }

    if (instruction.length < 3) {
      return NextResponse.json(
        { error: 'Enter a clear prompt describing how to update this test case.' },
        { status: 400 }
      );
    }

    const routesContext =
      Array.isArray(body.discoveredRoutes) && body.discoveredRoutes.length > 0
        ? `Discovered App Routes: ${body.discoveredRoutes.slice(0, 20).join(', ')}`
        : '';

    const promptInput = [
      body.repoFullName ? `Repository: ${body.repoFullName}` : '',
      body.targetUrl ? `Target Application URL: ${body.targetUrl}` : '',
      routesContext,
      `\nCurrent Test Case (JSON):\n${JSON.stringify(
        {
          title: currentTest.title,
          category: currentTest.category,
          priority: currentTest.priority,
          description: currentTest.description,
          targetPath: currentTest.targetPath,
          sourceFiles: currentTest.sourceFiles,
          steps: currentTest.steps.map((s) => ({
            action: s.action,
            selector: s.selector,
            value: s.value,
            description: s.description,
          })),
        },
        null,
        2
      )}`,
      `\nUser Edit Instruction:\n${instruction}`,
      `\nReturn the complete updated test case applying the user's instruction while preserving all unaffected steps and details.`,
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await createStructuredInteraction({
      thinkingLevel: 'low',
      timeoutMs: 28_000,
      systemInstruction: `You are a Principal QA Automation Engineer editing an existing Playwright browser test case based on a user's targeted instruction.
Rules:
1. Apply the user's edit instruction faithfully while keeping unrelated steps, selectors, and metadata intact unless the prompt asks to change them.
2. Keep steps executable in a real cloud Chromium browser via Playwright.
3. Only use these exact step action names: goto, click, fill, press, waitForSelector, waitForTimeout, assertVisible, assertText, assertTitle, assertUrl, screenshot.
4. Prefer resilient Playwright selectors (semantic tags, aria-label, input[type='...'], role/text selectors like "text=Sign in").
5. Keep "targetPath" consistent with the first "goto" step when navigating to a relative route.
6. Provide a concise 1-sentence "changeSummary" explaining what was modified in plain English.`,
      input: promptInput,
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          category: { type: 'string' },
          priority: { type: 'string', enum: ['Critical', 'High', 'Medium'] },
          description: { type: 'string' },
          targetPath: { type: 'string' },
          sourceFiles: {
            type: 'array',
            items: { type: 'string' },
          },
          changeSummary: { type: 'string' },
          steps: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                action: {
                  type: 'string',
                  enum: [
                    'goto',
                    'click',
                    'fill',
                    'press',
                    'waitForSelector',
                    'waitForTimeout',
                    'assertVisible',
                    'assertText',
                    'assertTitle',
                    'assertUrl',
                    'screenshot',
                  ],
                },
                selector: { type: 'string' },
                value: { type: 'string' },
                description: { type: 'string' },
              },
              required: ['action', 'description'],
            },
          },
        },
        required: [
          'title',
          'category',
          'priority',
          'description',
          'targetPath',
          'sourceFiles',
          'changeSummary',
          'steps',
        ],
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return NextResponse.json(
        { error: 'AI did not return an updated test case. Please try again.' },
        { status: 502 }
      );
    }

    const cleanedJson = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    let edited: EditedTestRaw;
    try {
      edited = JSON.parse(cleanedJson) as EditedTestRaw;
    } catch {
      return NextResponse.json(
        { error: 'AI returned an unexpected format. Please try applying your prompt again.' },
        { status: 502 }
      );
    }

    const cleanPath =
      edited.targetPath?.startsWith('/') || edited.targetPath?.startsWith('http')
        ? edited.targetPath.trim()
        : `/${(edited.targetPath || '').trim()}`;

    const cleanSteps: TestStep[] = (edited.steps || [])
      .filter((s) => ALLOWED_ACTIONS.has(s.action as PlaywrightStepAction))
      .map((s, idx) => ({
        id: `${currentTest.id}-step-${Date.now()}-${idx + 1}`,
        action: s.action as PlaywrightStepAction,
        selector: s.selector?.trim() || undefined,
        value: s.value?.trim() || undefined,
        description: s.description?.trim() || `${s.action} step`,
      }));

    if (cleanSteps.length === 0) {
      return NextResponse.json(
        { error: 'AI edit produced no valid Playwright steps. Please rephrase your prompt.' },
        { status: 422 }
      );
    }

    const priority: TestPriority =
      edited.priority === 'Critical' ||
      edited.priority === 'High' ||
      edited.priority === 'Medium'
        ? edited.priority
        : currentTest.priority;

    const title = (edited.title || currentTest.title).trim().slice(0, 255);
    const category = (edited.category || currentTest.category || 'Functional')
      .trim()
      .slice(0, 100);
    const description = (edited.description ?? currentTest.description).trim();
    const sourceFiles = Array.isArray(edited.sourceFiles)
      ? edited.sourceFiles.slice(0, 10)
      : currentTest.sourceFiles;

    const playwrightScript = stepsToPlaywrightScript({
      title,
      targetPath: cleanPath,
      steps: cleanSteps,
    });

    const updatedTestCase: TestCase = {
      ...currentTest,
      title,
      category,
      priority,
      description,
      targetPath: cleanPath.slice(0, 500),
      sourceFiles,
      steps: cleanSteps,
      playwrightScript,
      updatedAt: new Date().toISOString(),
    };

    if (body.persist) {
      const { TestCaseRecord } = await getDbModels();
      const existing = await TestCaseRecord.findOne({
        where: { id: currentTest.id, userId: auth.ctx.user.id },
      });
      if (existing) {
        await existing.update({
          title: updatedTestCase.title,
          category: updatedTestCase.category,
          priority: updatedTestCase.priority,
          description: updatedTestCase.description,
          targetPath: updatedTestCase.targetPath,
          sourceFilesJson: updatedTestCase.sourceFiles,
          stepsJson: updatedTestCase.steps,
          playwrightScript: updatedTestCase.playwrightScript,
        });
      }
    }

    return NextResponse.json({
      testCase: updatedTestCase,
      changeSummary:
        edited.changeSummary?.trim() || 'Updated test case steps and Playwright script.',
    });
  } catch (err) {
    const { message, status } = formatGeminiError(
      err,
      'Failed to edit test case with AI.'
    );
    return NextResponse.json({ error: message }, { status });
  }
}
