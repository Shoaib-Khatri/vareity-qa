import { NextRequest, NextResponse } from 'next/server';
import { encryptSecret } from '@/lib/crypto';
import { getDbModels } from '@/lib/models';
import {
  OAUTH_STATE_COOKIE_NAME,
  consumeOAuthState,
  getGitHubRedirectUri,
  isHttpsApp,
  renderOAuthCallbackHtml,
} from '@/lib/oauth';

const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code') ?? undefined;
  const state = request.nextUrl.searchParams.get('state') ?? undefined;
  const error = request.nextUrl.searchParams.get('error') ?? undefined;
  const stateNonce = request.cookies.get(OAUTH_STATE_COOKIE_NAME)?.value;

  const secure = isHttpsApp();
  const clearStateCookie = (resp: NextResponse) => {
    resp.cookies.set(OAUTH_STATE_COOKIE_NAME, '', {
      httpOnly: true,
      secure,
      sameSite: secure ? 'none' : 'lax',
      path: '/auth/callback',
      maxAge: 0,
    });
    return resp;
  };

  if (error || !code) {
    return clearStateCookie(
      new NextResponse(renderOAuthCallbackHtml(false, error || 'GitHub authorization was cancelled.'), {
        status: 400,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      })
    );
  }

  const stateCheck = consumeOAuthState(state, stateNonce);
  if (!stateCheck.valid) {
    return clearStateCookie(
      new NextResponse(
        renderOAuthCallbackHtml(
          false,
          'OAuth security verification failed. Ensure third-party cookies are enabled and try again.'
        ),
        {
          status: 400,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }
      )
    );
  }

  try {
    const tokenResp = await fetch(GITHUB_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: process.env['GITHUB_CLIENT_ID'] || '',
        client_secret: process.env['GITHUB_CLIENT_SECRET'] || '',
        code,
        redirect_uri: getGitHubRedirectUri(),
      }),
      cache: 'no-store',
    });

    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'GitHub token exchange failed.');
    }

    // Fetch GitHub profile metadata
    const profileResp = await fetch('https://api.github.com/user', {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${tokenData.access_token}`,
        'User-Agent': 'Verity-QA-Agent',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      cache: 'no-store',
    });

    let githubUsername = 'github-user';
    let githubAvatarUrl: string | null = null;
    if (profileResp.ok) {
      const profile = (await profileResp.json()) as { login?: string; avatar_url?: string };
      if (profile.login) githubUsername = profile.login;
      if (profile.avatar_url && profile.avatar_url.startsWith('https://')) {
        githubAvatarUrl = profile.avatar_url;
      }
    }

    const { User } = await getDbModels();
    const user = await User.findByPk(stateCheck.userId);
    if (!user) {
      throw new Error('Account no longer exists.');
    }

    await user.update({
      githubAccessTokenEnc: encryptSecret(tokenData.access_token),
      githubUsername,
      githubAvatarUrl,
    });

    const response = new NextResponse(renderOAuthCallbackHtml(true), {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
    return clearStateCookie(response);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'GitHub token exchange failed.';
    return clearStateCookie(
      new NextResponse(renderOAuthCallbackHtml(false, message), {
        status: 500,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      })
    );
  }
}
