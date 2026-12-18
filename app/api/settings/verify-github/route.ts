import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, resolveUserGithubToken } from '@/lib/auth';

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, { isMutation: true });
  if (!auth.ok) return auth.response;

  try {
    const { token, source } = await resolveUserGithubToken(auth.ctx.user, req);

    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Verity-QA-Agent',
      'X-GitHub-Api-Version': '2022-11-28',
    };

    if (token) {
      headers.Authorization = `Bearer ${token}`;
      const res = await fetch('https://api.github.com/user', {
        headers,
        cache: 'no-store',
      });

      if (res.status === 401) {
        return NextResponse.json(
          { connected: false, message: 'GitHub credentials are invalid or expired.' },
          { status: 401 }
        );
      }
      if (!res.ok) {
        return NextResponse.json(
          { connected: false, message: `GitHub API returned status ${res.status}.` },
          { status: res.status }
        );
      }

      const data = (await res.json()) as { login?: string };
      const remaining = Number(res.headers.get('x-ratelimit-remaining') ?? 0);
      const limit = Number(res.headers.get('x-ratelimit-limit') ?? 5000);
      const viaLabel = source === 'oauth' ? 'GitHub OAuth' : 'Personal Access Token';

      return NextResponse.json({
        connected: true,
        mode: 'authenticated',
        source,
        username: data.login || 'authenticated-user',
        rateLimitRemaining: remaining,
        rateLimitTotal: limit,
        message: `Connected via ${viaLabel} as @${data.login || 'user'} (${remaining}/${limit} API requests remaining).`,
      });
    }

    const rateRes = await fetch('https://api.github.com/rate_limit', {
      headers,
      cache: 'no-store',
    });
    const rateData = (await rateRes.json()) as {
      resources?: { core?: { remaining?: number; limit?: number } };
    };
    const remaining = rateData.resources?.core?.remaining ?? 0;
    const limit = rateData.resources?.core?.limit ?? 60;

    return NextResponse.json({
      connected: true,
      mode: 'public',
      source: 'none',
      rateLimitRemaining: remaining,
      rateLimitTotal: limit,
      message: `Public read-only access active (${remaining}/${limit} requests/hr). Connect GitHub to browse all repositories.`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to reach GitHub API.';
    return NextResponse.json({ connected: false, message }, { status: 500 });
  }
}
