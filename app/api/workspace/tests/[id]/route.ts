import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getDbModels, mapTestCaseRecord } from '@/lib/models';
import type { TestCase, TestPriority } from '@/lib/types';

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req, { isMutation: true });
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!id || id.length > 120) {
    return NextResponse.json({ error: 'Invalid test case ID.' }, { status: 400 });
  }

  try {
    const { TestCaseRecord } = await getDbModels();
    const existing = await TestCaseRecord.findOne({
      where: { id, userId: auth.ctx.user.id },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Test case not found.' }, { status: 404 });
    }

    const body = (await req.json()) as Partial<TestCase>;
    const priority: TestPriority | undefined =
      body.priority === 'Critical' || body.priority === 'High' || body.priority === 'Medium'
        ? body.priority
        : undefined;

    await existing.update({
      title: typeof body.title === 'string' ? body.title.slice(0, 255) : existing.title,
      category: typeof body.category === 'string' ? body.category.slice(0, 100) : existing.category,
      priority: priority ?? existing.priority,
      description: typeof body.description === 'string' ? body.description : existing.description,
      targetPath:
        typeof body.targetPath === 'string' ? body.targetPath.slice(0, 500) : existing.targetPath,
      sourceFilesJson: Array.isArray(body.sourceFiles)
        ? body.sourceFiles.slice(0, 10)
        : existing.sourceFilesJson,
      stepsJson: Array.isArray(body.steps) ? body.steps : existing.stepsJson,
      playwrightScript:
        typeof body.playwrightScript === 'string'
          ? body.playwrightScript
          : existing.playwrightScript,
      selected: typeof body.selected === 'boolean' ? body.selected : existing.selected,
    });

    return NextResponse.json({ testCase: mapTestCaseRecord(existing) });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to update test case.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req, { isMutation: true });
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!id || id.length > 120) {
    return NextResponse.json({ error: 'Invalid test case ID.' }, { status: 400 });
  }

  const { TestCaseRecord } = await getDbModels();
  const deleted = await TestCaseRecord.destroy({
    where: { id, userId: auth.ctx.user.id },
  });

  if (!deleted) {
    return NextResponse.json({ error: 'Test case not found.' }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
