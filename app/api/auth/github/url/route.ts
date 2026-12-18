import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import {
  OAUTH_STATE_COOKIE_NAME,
  createOAuthState,
  getGitHubRedirectUri,
  isHttpsApp,
} from '@/lib/oauth';

const GITHUB_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const clientId = process.env['GITHUB_CLIENT_ID']?.trim();
  const clientSecret = process.env['GITHUB_CLIENT_SECRET']?.trim();
  if (!clientId || !clientSecret) {
    return NextResponse.json(
      {
        error:
          'GitHub OAuth is not configured yet. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Settings > Secrets.',
        code: 'MISSING_GITHUB_OAUTH_CONFIG',
        callbackUrl: getGitHubRedirectUri(),
      },
      { status: 500 }
    );
  }

  const { state, nonce } = createOAuthState(auth.ctx.user.id);
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getGitHubRedirectUri(),
    response_type: 'code',
    scope: 'repo read:user',
    state,
  });

  const response = NextResponse.json({
    url: `${GITHUB_AUTHORIZE_URL}?${params.toString()}`,
  });

  const secure = isHttpsApp();
  response.cookies.set(OAUTH_STATE_COOKIE_NAME, nonce, {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path: '/auth/callback',
    maxAge: 600,
  });

  return response;
}
