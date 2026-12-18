import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { encryptSecret } from '@/lib/crypto';
import { getDbModels } from '@/lib/models';

export async function PUT(req: NextRequest) {
  const auth = await requireAuth(req, { isMutation: true });
  if (!auth.ok) return auth.response;

  const userId = auth.ctx.user.id;

  try {
    const body = (await req.json()) as {
      githubToken?: string;
      clearGithubPat?: boolean;
      browserbaseApiKey?: string;
      clearBrowserbaseApiKey?: boolean;
      browserbaseProjectId?: string;
      defaultTargetUrl?: string;
      viewportWidth?: number;
      viewportHeight?: number;
      stepTimeoutMs?: number;
      captureStepScreenshots?: boolean;
    };

    const { UserSetting } = await getDbModels();
    const [setting] = await UserSetting.findOrCreate({
      where: { userId },
      defaults: {
        userId,
        defaultTargetUrl: '',
        viewportWidth: 1280,
        viewportHeight: 800,
        stepTimeoutMs: 12000,
        captureStepScreenshots: true,
      },
    });

    const patch: Partial<{
      githubPatEnc: string | null;
      browserbaseApiKeyEnc: string | null;
      browserbaseProjectId: string | null;
      defaultTargetUrl: string;
      viewportWidth: number;
      viewportHeight: number;
      stepTimeoutMs: number;
      captureStepScreenshots: boolean;
    }> = {};

    if (body.clearGithubPat) {
      patch.githubPatEnc = null;
    } else if (typeof body.githubToken === 'string' && body.githubToken.trim()) {
      patch.githubPatEnc = encryptSecret(body.githubToken.trim());
    }

    if (body.clearBrowserbaseApiKey) {
      patch.browserbaseApiKeyEnc = null;
    } else if (typeof body.browserbaseApiKey === 'string' && body.browserbaseApiKey.trim()) {
      patch.browserbaseApiKeyEnc = encryptSecret(body.browserbaseApiKey.trim());
    }

    if (typeof body.browserbaseProjectId === 'string') {
      patch.browserbaseProjectId = body.browserbaseProjectId.trim().slice(0, 200) || null;
    }
    if (typeof body.defaultTargetUrl === 'string') {
      patch.defaultTargetUrl = body.defaultTargetUrl.trim().slice(0, 500);
    }
    if (typeof body.viewportWidth === 'number') {
      patch.viewportWidth = Math.min(Math.max(Math.round(body.viewportWidth), 360), 1920);
    }
    if (typeof body.viewportHeight === 'number') {
      patch.viewportHeight = Math.min(Math.max(Math.round(body.viewportHeight), 480), 1200);
    }
    if (typeof body.stepTimeoutMs === 'number') {
      patch.stepTimeoutMs = Math.min(Math.max(Math.round(body.stepTimeoutMs), 3000), 30000);
    }
    if (typeof body.captureStepScreenshots === 'boolean') {
      patch.captureStepScreenshots = body.captureStepScreenshots;
    }

    await setting.update(patch);

    return NextResponse.json({
      settings: {
        githubToken: '',
        browserbaseApiKey: '',
        browserbaseProjectId: setting.browserbaseProjectId || '',
        defaultTargetUrl: setting.defaultTargetUrl || '',
        viewportWidth: setting.viewportWidth,
        viewportHeight: setting.viewportHeight,
        stepTimeoutMs: setting.stepTimeoutMs,
        captureStepScreenshots: setting.captureStepScreenshots,
        hasSavedGithubPat: Boolean(setting.githubPatEnc),
        hasSavedBrowserbaseKey: Boolean(setting.browserbaseApiKeyEnc),
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to save settings.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
