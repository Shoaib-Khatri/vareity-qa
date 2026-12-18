import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, serializeUser } from '@/lib/auth';
import {
  getDbModels,
  mapExecutionRunRecord,
  mapTestCaseRecord,
} from '@/lib/models';
import { DEFAULT_SETTINGS, type AgentSettings, type SavedProjectSummary } from '@/lib/types';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const userId = auth.ctx.user.id;

  try {
    const { UserSetting, RepositoryProject, TestCaseRecord, ExecutionRunRecord } =
      await getDbModels();
    const [settingRow, projectRows, testRows, runRows] = await Promise.all([
      UserSetting.findOne({ where: { userId } }),
      RepositoryProject.findAll({
        where: { userId },
        order: [['analyzedAt', 'DESC']],
        limit: 15,
      }),
      TestCaseRecord.findAll({
        where: { userId },
        order: [['createdAt', 'DESC']],
        limit: 300,
      }),
      ExecutionRunRecord.findAll({
        where: { userId },
        order: [['startedAt', 'DESC']],
        limit: 30,
      }),
    ]);

    const settings: AgentSettings = {
      ...DEFAULT_SETTINGS,
      githubToken: '',
      browserbaseApiKey: '',
      browserbaseProjectId: settingRow?.browserbaseProjectId || '',
      defaultTargetUrl: settingRow?.defaultTargetUrl || '',
      viewportWidth: settingRow?.viewportWidth ?? 1280,
      viewportHeight: settingRow?.viewportHeight ?? 800,
      stepTimeoutMs: settingRow?.stepTimeoutMs ?? 12000,
      captureStepScreenshots: settingRow?.captureStepScreenshots ?? true,
      hasSavedGithubPat: Boolean(settingRow?.githubPatEnc),
      hasSavedBrowserbaseKey: Boolean(settingRow?.browserbaseApiKeyEnc),
    };

    const latestProject = projectRows[0] || null;
    const savedProjects: SavedProjectSummary[] = projectRows.map((p) => ({
      id: p.id,
      fullName: p.fullName,
      branch: p.branch,
      targetUrl: p.targetUrl || '',
      framework: p.analysisJson?.framework || 'Web Application',
      analyzedAt: p.analyzedAt.toISOString(),
    }));

    return NextResponse.json({
      user: serializeUser(auth.ctx.user),
      settings,
      latestProject: latestProject
        ? {
            id: latestProject.id,
            fullName: latestProject.fullName,
            branch: latestProject.branch,
            targetUrl: latestProject.targetUrl,
            analysis: latestProject.analysisJson,
          }
        : null,
      savedProjects,
      testCases: testRows.map(mapTestCaseRecord),
      runHistory: runRows.map(mapExecutionRunRecord),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to load workspace from PostgreSQL.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
