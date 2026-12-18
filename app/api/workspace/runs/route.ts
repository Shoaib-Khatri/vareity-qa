import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getDbModels } from '@/lib/models';

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req, { isMutation: true });
  if (!auth.ok) return auth.response;

  const { ExecutionRunRecord } = await getDbModels();
  await ExecutionRunRecord.destroy({ where: { userId: auth.ctx.user.id } });
  return NextResponse.json({ ok: true });
}
