import { NextResponse } from 'next/server';
import { isDatabaseConfigured } from '@/lib/db';
import { getGitHubRedirectUri } from '@/lib/oauth';

export async function GET() {
  return NextResponse.json({
    geminiConfigured: Boolean(process.env['GEMINI_API_KEY']),
    databaseConfigured: isDatabaseConfigured(),
    githubOAuthConfigured: Boolean(
      process.env['GITHUB_CLIENT_ID'] && process.env['GITHUB_CLIENT_SECRET']
    ),
    githubCallbackUrl: getGitHubRedirectUri(),
    serverGithubTokenConfigured: Boolean(process.env['GITHUB_TOKEN']),
    serverBrowserbaseConfigured: Boolean(
      process.env['BROWSERBASE_API_KEY'] && process.env['BROWSERBASE_PROJECT_ID']
    ),
  });
}
