import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getDbModels } from '@/lib/models';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const { RepositoryProject } = await getDbModels();
  const project = await RepositoryProject.findOne({
    where: { id, userId: auth.ctx.user.id },
  });
  if (!project) {
    return NextResponse.json({ error: 'Project not found.' }, { status: 404 });
  }

  return NextResponse.json({
    project: {
      id: project.id,
      fullName: project.fullName,
      branch: project.branch,
      targetUrl: project.targetUrl,
      analysis: project.analysisJson,
    },
  });
}
