import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedContext, serializeUser } from '@/lib/auth';
import { isDatabaseConfigured } from '@/lib/db';
import { getGitHubRedirectUri } from '@/lib/oauth';

export async function GET(req: NextRequest) {
  const databaseConfigured = isDatabaseConfigured();
  const githubOAuthConfigured = Boolean(
    process.env['GITHUB_CLIENT_ID'] && process.env['GITHUB_CLIENT_SECRET']
  );
  const callbackUrl = getGitHubRedirectUri();

  if (!databaseConfigured) {
    return NextResponse.json({
      databaseConfigured: false,
      githubOAuthConfigured,
      callbackUrl,
      user: null,
    });
  }

  try {
    const ctx = await getAuthenticatedContext(req);
    return NextResponse.json({
      databaseConfigured: true,
      githubOAuthConfigured,
      callbackUrl,
      user: ctx ? serializeUser(ctx.user) : null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Database connection error.';
    return NextResponse.json(
      {
        databaseConfigured: true,
        databaseError: message,
        githubOAuthConfigured,
        callbackUrl,
        user: null,
      },
      { status: 503 }
    );
  }
}
