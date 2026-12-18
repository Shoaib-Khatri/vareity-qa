import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getDbModels } from '@/lib/models';

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req, { isMutation: true });
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!id || id.length > 120) {
    return NextResponse.json({ error: 'Invalid run ID.' }, { status: 400 });
  }

  const { ExecutionRunRecord } = await getDbModels();
  const deleted = await ExecutionRunRecord.destroy({
    where: { id, userId: auth.ctx.user.id },
  });

  if (!deleted) {
    return NextResponse.json({ error: 'Run not found.' }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
