import type { PlaywrightStepAction, TestCase, TestStep } from './types';

function escapeSingleQuote(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function stepsToPlaywrightScript(params: {
  title: string;
  targetPath: string;
  steps: TestStep[];
}): string {
  const lines: string[] = [
    `import { test, expect } from '@playwright/test';`,
    ``,
    `test('${escapeSingleQuote(params.title)}', async ({ page }) => {`,
  ];

  const hasGoto = params.steps.some((s) => s.action === 'goto');
  if (!hasGoto) {
    const initialPath = params.targetPath || '/';
    lines.push(`  await page.goto('${escapeSingleQuote(initialPath)}');`);
  }

  for (const step of params.steps) {
    const sel = escapeSingleQuote(step.selector || '');
    const val = escapeSingleQuote(step.value || '');
    if (step.description) {
      lines.push(`  // ${step.description.replace(/\r?\n/g, ' ')}`);
    }
    switch (step.action) {
      case 'goto':
        lines.push(`  await page.goto('${val || escapeSingleQuote(params.targetPath || '/')}');`);
        break;
      case 'click':
        lines.push(`  await page.locator('${sel}').first().click();`);
        break;
      case 'fill':
        lines.push(`  await page.locator('${sel}').first().fill('${val}');`);
        break;
      case 'press':
        lines.push(
          sel
            ? `  await page.locator('${sel}').first().press('${val || 'Enter'}');`
            : `  await page.keyboard.press('${val || 'Enter'}');`
        );
        break;
      case 'waitForSelector':
        lines.push(`  await page.waitForSelector('${sel}', { state: 'visible' });`);
        break;
      case 'waitForTimeout': {
        const ms = Math.min(Math.max(Number(step.value) || 1000, 100), 10000);
        lines.push(`  await page.waitForTimeout(${ms});`);
        break;
      }
      case 'assertVisible':
        lines.push(`  await expect(page.locator('${sel}').first()).toBeVisible();`);
        break;
      case 'assertText':
        lines.push(`  await expect(page.locator('${sel || 'body'}').first()).toContainText('${val}');`);
        break;
      case 'assertTitle':
        lines.push(`  await expect(page).toHaveTitle(/${escapeSingleQuote(step.value || '')}/i);`);
        break;
      case 'assertUrl':
        lines.push(`  await expect(page).toHaveURL(/${escapeSingleQuote(step.value || '')}/i);`);
        break;
      case 'screenshot':
        lines.push(`  await page.screenshot({ fullPage: false });`);
        break;
    }
  }

  lines.push(`});`);
  return lines.join('\n');
}

function unquote(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith('`') && trimmed.endsWith('`'))
  ) {
    return trimmed
      .slice(1, -1)
      .replace(/\\'/g, "'")
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
  }
  if (trimmed.startsWith('/') && /\/[a-z]*$/i.test(trimmed)) {
    return trimmed.replace(/^\/|\/[a-z]*$/gi, '');
  }
  return trimmed;
}

/**
 * Safely parses Playwright TypeScript statements into structured TestSteps
 * without ever evaluating arbitrary code on the server.
 */
export function parsePlaywrightScriptToSteps(script: string, fallbackPath = '/'): TestStep[] {
  const lines = script.split(/\r?\n/);
  const steps: TestStep[] = [];
  let pendingComment = '';

  const pushStep = (action: PlaywrightStepAction, description: string, selector?: string, value?: string) => {
    steps.push({
      id: `step-${steps.length + 1}`,
      action,
      selector: selector || undefined,
      value: value || undefined,
      description: pendingComment || description,
    });
    pendingComment = '';
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('//')) {
      pendingComment = line.replace(/^\/\/\s*/, '').trim();
      continue;
    }

    // page.goto('...')
    const gotoMatch = line.match(/page\.goto\(\s*(['"`][^'"`]+['"`])/);
    if (gotoMatch) {
      const target = unquote(gotoMatch[1]);
      pushStep('goto', `Navigate to ${target}`, undefined, target);
      continue;
    }

    // page.locator('...').click() or page.click('...')
    const locClickMatch = line.match(/page\.locator\(\s*(['"`][^'"`]+['"`])\s*\)(?:\.first\(\))?\.click\(/);
    if (locClickMatch) {
      const sel = unquote(locClickMatch[1]);
      pushStep('click', `Click element ${sel}`, sel);
      continue;
    }
    const directClickMatch = line.match(/page\.click\(\s*(['"`][^'"`]+['"`])/);
    if (directClickMatch) {
      const sel = unquote(directClickMatch[1]);
      pushStep('click', `Click element ${sel}`, sel);
      continue;
    }

    // page.getByText('...').click()
    const getByTextClick = line.match(/page\.getByText\(\s*(['"`][^'"`]+['"`])\s*\)(?:\.first\(\))?\.click\(/);
    if (getByTextClick) {
      const txt = unquote(getByTextClick[1]);
      pushStep('click', `Click text "${txt}"`, `text=${txt}`);
      continue;
    }

    // page.locator('...').fill('...') or page.fill('...', '...')
    const locFillMatch = line.match(/page\.locator\(\s*(['"`][^'"`]+['"`])\s*\)(?:\.first\(\))?\.fill\(\s*(['"`][^'"`]*['"`])/);
    if (locFillMatch) {
      const sel = unquote(locFillMatch[1]);
      const val = unquote(locFillMatch[2]);
      pushStep('fill', `Fill ${sel}`, sel, val);
      continue;
    }
    const directFillMatch = line.match(/page\.fill\(\s*(['"`][^'"`]+['"`])\s*,\s*(['"`][^'"`]*['"`])/);
    if (directFillMatch) {
      const sel = unquote(directFillMatch[1]);
      const val = unquote(directFillMatch[2]);
      pushStep('fill', `Fill ${sel}`, sel, val);
      continue;
    }

    // page.locator('...').press('...') or page.keyboard.press('...')
    const locPressMatch = line.match(/page\.locator\(\s*(['"`][^'"`]+['"`])\s*\)(?:\.first\(\))?\.press\(\s*(['"`][^'"`]+['"`])/);
    if (locPressMatch) {
      const sel = unquote(locPressMatch[1]);
      const key = unquote(locPressMatch[2]);
      pushStep('press', `Press ${key} on ${sel}`, sel, key);
      continue;
    }
    const kbPressMatch = line.match(/page\.keyboard\.press\(\s*(['"`][^'"`]+['"`])/);
    if (kbPressMatch) {
      const key = unquote(kbPressMatch[1]);
      pushStep('press', `Press keyboard key ${key}`, undefined, key);
      continue;
    }

    // page.waitForSelector('...')
    const waitSelMatch = line.match(/page\.waitForSelector\(\s*(['"`][^'"`]+['"`])/);
    if (waitSelMatch) {
      const sel = unquote(waitSelMatch[1]);
      pushStep('waitForSelector', `Wait for ${sel} to appear`, sel);
      continue;
    }

    // page.waitForTimeout(1000)
    const waitTimeoutMatch = line.match(/page\.waitForTimeout\(\s*(\d+)\s*\)/);
    if (waitTimeoutMatch) {
      const ms = String(Math.min(Math.max(Number(waitTimeoutMatch[1]), 100), 10000));
      pushStep('waitForTimeout', `Wait ${ms}ms`, undefined, ms);
      continue;
    }

    // expect(page.locator('...')).toBeVisible()
    const visibleMatch = line.match(/expect\(\s*page\.locator\(\s*(['"`][^'"`]+['"`])\s*\)(?:\.first\(\))?\s*\)\.toBeVisible\(/);
    if (visibleMatch) {
      const sel = unquote(visibleMatch[1]);
      pushStep('assertVisible', `Verify ${sel} is visible`, sel);
      continue;
    }

    // expect(page.getByText('...')).toBeVisible()
    const textVisibleMatch = line.match(/expect\(\s*page\.getByText\(\s*(['"`][^'"`]+['"`])\s*\)(?:\.first\(\))?\s*\)\.toBeVisible\(/);
    if (textVisibleMatch) {
      const txt = unquote(textVisibleMatch[1]);
      pushStep('assertVisible', `Verify text "${txt}" is visible`, `text=${txt}`);
      continue;
    }

    // expect(page.locator('...')).toContainText('...') or toHaveText('...')
    const textMatch = line.match(/expect\(\s*page\.locator\(\s*(['"`][^'"`]+['"`])\s*\)(?:\.first\(\))?\s*\)\.(?:toContainText|toHaveText)\(\s*(['"`][^'"`]+['"`]|\/[^/]+\/[a-z]*)/);
    if (textMatch) {
      const sel = unquote(textMatch[1]);
      const expected = unquote(textMatch[2]);
      pushStep('assertText', `Verify ${sel} contains "${expected}"`, sel, expected);
      continue;
    }

    // expect(page).toHaveTitle(...)
    const titleMatch = line.match(/expect\(\s*page\s*\)\.toHaveTitle\(\s*(['"`][^'"`]+['"`]|\/[^/]+\/[a-z]*)/);
    if (titleMatch) {
      const expected = unquote(titleMatch[1]);
      pushStep('assertTitle', `Verify page title matches "${expected}"`, undefined, expected);
      continue;
    }

    // expect(page).toHaveURL(...)
    const urlMatch = line.match(/expect\(\s*page\s*\)\.toHaveURL\(\s*(['"`][^'"`]+['"`]|\/[^/]+\/[a-z]*)/);
    if (urlMatch) {
      const expected = unquote(urlMatch[1]);
      pushStep('assertUrl', `Verify URL matches "${expected}"`, undefined, expected);
      continue;
    }

    // page.screenshot(...)
    if (line.includes('page.screenshot(')) {
      pushStep('screenshot', 'Capture viewport screenshot');
      continue;
    }
  }

  if (steps.length === 0) {
    return [
      {
        id: 'step-1',
        action: 'goto',
        value: fallbackPath || '/',
        description: `Navigate to ${fallbackPath || '/'}`,
      },
      {
        id: 'step-2',
        action: 'assertVisible',
        selector: 'body',
        description: 'Verify page body renders cleanly',
      },
    ];
  }

  return steps;
}

export function exportTestSuiteToSpec(repoName: string, targetUrl: string, tests: TestCase[]): string {
  const header = [
    `// Generated by Verity QA for ${repoName}`,
    `// Target URL: ${targetUrl || 'Configure BASE_URL in playwright.config.ts'}`,
    `import { test, expect } from '@playwright/test';`,
    ``,
  ].join('\n');

  const body = tests
    .map((t) =>
      t.playwrightScript
        .replace(/^import\s+\{\s*test,\s*expect\s*\}\s+from\s+['"]@playwright\/test['"];?\s*/gm, '')
        .trim()
    )
    .join('\n\n');

  return `${header}\n${body}\n`;
}
