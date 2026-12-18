import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, resolveUserGithubToken } from '@/lib/auth';
import type { GitHubRepoItem } from '@/lib/types';

interface RawGitHubRepo {
  id: number;
  name: string;
  full_name: string;
  owner?: { login?: string };
  description: string | null;
  private: boolean;
  default_branch: string;
  homepage: string | null;
  language: string | null;
  updated_at: string;
  html_url: string;
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const { token, source } = await resolveUserGithubToken(auth.ctx.user, req);
    if (!token) {
      return NextResponse.json(
        {
          connected: false,
          repos: [],
          message: 'Connect your GitHub account to browse all available repositories.',
        },
        { status: 200 }
      );
    }

    const res = await fetch(
      'https://api.github.com/user/repos?sort=updated&per_page=100&affiliation=owner,collaborator,organization_member',
      {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'User-Agent': 'Verity-QA-Agent',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        cache: 'no-store',
      }
    );

    if (res.status === 401) {
      return NextResponse.json(
        {
          connected: false,
          repos: [],
          error: 'Your GitHub authorization expired. Please reconnect your GitHub account.',
        },
        { status: 401 }
      );
    }

    if (!res.ok) {
      return NextResponse.json(
        { error: `GitHub returned status ${res.status} while listing repositories.` },
        { status: res.status }
      );
    }

    const rawRepos = (await res.json()) as RawGitHubRepo[];
    const repos: GitHubRepoItem[] = rawRepos.map((r) => ({
      id: r.id,
      name: r.name,
      fullName: r.full_name,
      owner: r.owner?.login || r.full_name.split('/')[0] || '',
      description: r.description || '',
      private: Boolean(r.private),
      defaultBranch: r.default_branch || 'main',
      homepage: r.homepage || '',
      language: r.language || 'Unknown',
      updatedAt: r.updated_at,
      htmlUrl: r.html_url,
    }));

    return NextResponse.json({
      connected: true,
      source,
      username: auth.ctx.user.githubUsername,
      repos,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to fetch GitHub repositories.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
