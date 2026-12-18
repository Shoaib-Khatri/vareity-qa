import { NextRequest, NextResponse } from 'next/server';
import { Op } from 'sequelize';
import { requireAuth } from '@/lib/auth';
import { getDbModels, mapTestCaseRecord } from '@/lib/models';
import type { TestCase, TestPriority } from '@/lib/types';

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, { isMutation: true });
  if (!auth.ok) return auth.response;

  try {
    const body = (await req.json()) as { testCase?: TestCase; repoFullName?: string };
    const tc = body.testCase;
    if (!tc || !tc.id || !tc.title) {
      return NextResponse.json({ error: 'Valid test case payload is required.' }, { status: 400 });
    }

    const priority: TestPriority =
      tc.priority === 'Critical' || tc.priority === 'High' || tc.priority === 'Medium'
        ? tc.priority
        : 'High';

    const { TestCaseRecord } = await getDbModels();
    const created = await TestCaseRecord.create({
      id: tc.id.slice(0, 120),
      userId: auth.ctx.user.id,
      repoFullName: (body.repoFullName || '').slice(0, 255),
      title: tc.title.slice(0, 255),
      category: (tc.category || 'Functional').slice(0, 100),
      priority,
      description: tc.description || '',
      targetPath: (tc.targetPath || '/').slice(0, 500),
      sourceFilesJson: Array.isArray(tc.sourceFiles) ? tc.sourceFiles.slice(0, 10) : [],
      stepsJson: Array.isArray(tc.steps) ? tc.steps : [],
      playwrightScript: tc.playwrightScript || '',
      selected: tc.selected !== false,
    });

    return NextResponse.json({ testCase: mapTestCaseRecord(created) }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to save test case.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuth(req, { isMutation: true });
  if (!auth.ok) return auth.response;

  try {
    const body = (await req.json()) as { selected?: boolean; repoFullName?: string };
    if (typeof body.selected !== 'boolean') {
      return NextResponse.json({ error: 'selected boolean is required.' }, { status: 400 });
    }

    const { TestCaseRecord } = await getDbModels();
    const whereClause: Record<string, unknown> = { userId: auth.ctx.user.id };
    if (typeof body.repoFullName === 'string') {
      const normalized = body.repoFullName.trim();
      if (normalized === '' || normalized === 'Custom Suite') {
        whereClause.repoFullName = { [Op.in]: ['', 'Custom Suite'] };
      } else {
        whereClause.repoFullName = normalized.slice(0, 255);
      }
    }

    await TestCaseRecord.update(
      { selected: body.selected },
      { where: whereClause }
    );

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to update selection.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
