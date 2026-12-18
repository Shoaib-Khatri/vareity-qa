import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { createStructuredInteraction, formatGeminiError } from '@/lib/gemini';
import { getDbModels } from '@/lib/models';
import { stepsToPlaywrightScript } from '@/lib/playwright-script';
import type { CodebaseAnalysis, PlaywrightStepAction, TestCase, TestPriority, TestStep } from '@/lib/types';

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

interface GeneratedTestRaw {
  title: string;
  category: string;
  priority: TestPriority;
  description: string;
  targetPath: string;
  sourceFiles: string[];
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
      analysis?: CodebaseAnalysis;
      projectId?: string;
      targetUrl?: string;
      focusPrompt?: string;
      count?: number;
      replaceExisting?: boolean;
    };

    if (!body.analysis || !body.analysis.fullName) {
      return NextResponse.json(
        { error: 'A completed codebase analysis is required before generating test cases.' },
        { status: 400 }
      );
    }

    const analysis = body.analysis;
    const requestedCount = Math.min(Math.max(Number(body.count) || 5, 2), 10);
    const focusPrompt = (body.focusPrompt || '').trim().slice(0, 800);
    const targetUrl = (body.targetUrl || analysis.homepage || '').trim();

    const codeContext = analysis.fileSnippets
      .slice(0, 10)
      .map((f) => `--- FILE: ${f.path} ---\n${f.snippet}`)
      .join('\n\n');

    const prompt = [
      `Repository: ${analysis.fullName} (branch: ${analysis.branch})`,
      `Framework: ${analysis.framework} | Language: ${analysis.primaryLanguage}`,
      `Description: ${analysis.description}`,
      `Target Live URL: ${targetUrl || '(relative routes starting with /)'}`,
      `Discovered Routes: ${analysis.discoveredRoutes.join(', ')}`,
      `Project Tree Sample (${analysis.totalFiles} files total):\n${analysis.treePreview.slice(0, 50).join('\n')}`,
      focusPrompt ? `Additional QA Focus from User: ${focusPrompt}` : '',
      `\nKey Source Files:\n${codeContext}`,
      `\nGenerate exactly ${requestedCount} high-value, realistic end-to-end QA test cases for this codebase that can run inside a real cloud Chromium browser via Playwright.`,
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await createStructuredInteraction({
      thinkingLevel: 'low',
      timeoutMs: 35_000,
      systemInstruction: `You are a Principal QA Automation Engineer generating executable Playwright browser tests from a real GitHub codebase.
Rules:
1. Ground every test case in real routes, headings, links, buttons, inputs, or interactive behaviors visible in the provided source files.
2. Always begin each test's steps with a "goto" step using the relative route path (like "/" or "/pricing").
3. Use resilient Playwright selectors: semantic tags ("header", "main", "nav", "h1", "form", "button", "a[href*='...']"), role/aria attributes ("[aria-label='...']", "input[type='email']"), or Playwright text selectors ("text=Sign in"). Avoid brittle generated CSS module hashes or nth-child chains.
4. Keep each test focused (3 to 7 concrete steps) and end with a meaningful assertion ("assertVisible", "assertText", "assertTitle", or "assertUrl") plus an optional "screenshot" step if helpful.
5. Only use these exact step action names: goto, click, fill, press, waitForSelector, waitForTimeout, assertVisible, assertText, assertTitle, assertUrl, screenshot.
6. Write concise, plain-English descriptions for each test and step so engineers reviewing logs immediately understand what was verified.`,
      input: prompt,
      schema: {
        type: 'object',
        properties: {
          testCases: {
            type: 'array',
            items: {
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
              required: ['title', 'category', 'priority', 'description', 'targetPath', 'sourceFiles', 'steps'],
            },
          },
        },
        required: ['testCases'],
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return NextResponse.json(
        { error: 'AI did not return generated test cases. Please try again.' },
        { status: 502 }
      );
    }

    const parsed = JSON.parse(rawText) as { testCases?: GeneratedTestRaw[] };
    const generated = parsed.testCases || [];
    const now = new Date().toISOString();

    const testCases: TestCase[] = generated.map((item, idx) => {
      const cleanPath = item.targetPath?.startsWith('/') || item.targetPath?.startsWith('http')
        ? item.targetPath
        : `/${item.targetPath || ''}`;

      const cleanSteps: TestStep[] = (item.steps || [])
        .filter((s) => ALLOWED_ACTIONS.has(s.action as PlaywrightStepAction))
        .map((s, sIdx) => ({
          id: `tc-${idx + 1}-step-${sIdx + 1}`,
          action: s.action as PlaywrightStepAction,
          selector: s.selector?.trim() || undefined,
          value: s.value?.trim() || undefined,
          description: s.description?.trim() || `${s.action} step`,
        }));

      if (cleanSteps.length === 0) {
        cleanSteps.push(
          { id: `tc-${idx + 1}-step-1`, action: 'goto', value: cleanPath, description: `Navigate to ${cleanPath}` },
          { id: `tc-${idx + 1}-step-2`, action: 'assertVisible', selector: 'body', description: 'Verify page loads' }
        );
      }

      const priority: TestPriority =
        item.priority === 'Critical' || item.priority === 'High' || item.priority === 'Medium'
          ? item.priority
          : 'High';

      return {
        id: `tc-${Date.now()}-${idx + 1}`,
        repoFullName: analysis.fullName,
        projectId: body.projectId || null,
        title: item.title || `Test Case ${idx + 1}`,
        category: item.category || 'Functional',
        priority,
        description: item.description || 'Verifies core application workflow.',
        targetPath: cleanPath,
        sourceFiles: Array.isArray(item.sourceFiles) ? item.sourceFiles.slice(0, 5) : [],
        steps: cleanSteps,
        playwrightScript: stepsToPlaywrightScript({
          title: item.title || `Test Case ${idx + 1}`,
          targetPath: cleanPath,
          steps: cleanSteps,
        }),
        selected: true,
        updatedAt: now,
      };
    });

    const { TestCaseRecord } = await getDbModels();
    if (body.replaceExisting !== false) {
      await TestCaseRecord.destroy({
        where: {
          userId: auth.ctx.user.id,
          repoFullName: analysis.fullName,
        },
      });
    }

    await TestCaseRecord.bulkCreate(
      testCases.map((tc) => ({
        id: tc.id,
        userId: auth.ctx.user.id,
        projectId: body.projectId || null,
        repoFullName: analysis.fullName,
        title: tc.title.slice(0, 255),
        category: tc.category.slice(0, 100),
        priority: tc.priority,
        description: tc.description,
        targetPath: tc.targetPath.slice(0, 500),
        sourceFilesJson: tc.sourceFiles,
        stepsJson: tc.steps,
        playwrightScript: tc.playwrightScript,
        selected: tc.selected,
      }))
    );

    return NextResponse.json({ testCases });
  } catch (err) {
    const { message, status } = formatGeminiError(
      err,
      'Failed to generate Playwright test cases.'
    );
    return NextResponse.json({ error: message }, { status });
  }
}
