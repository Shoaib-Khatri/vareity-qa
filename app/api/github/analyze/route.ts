import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, resolveUserGithubToken } from '@/lib/auth';
import { getDbModels } from '@/lib/models';
import { parseGitHubRepoUrl, validateBranchName } from '@/lib/security';
import type { CodebaseAnalysis, RepoFileSnippet } from '@/lib/types';

interface GitTreeItem {
  path: string;
  type: 'blob' | 'tree';
  size?: number;
}

const SKIP_DIRS = [
  'node_modules/',
  '.git/',
  '.next/',
  'dist/',
  'build/',
  'coverage/',
  '.vercel/',
  'vendor/',
  '__pycache__/',
];

const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.vue', '.svelte', '.html', '.json', '.md'];

function isSkippedPath(p: string): boolean {
  return SKIP_DIRS.some((dir) => p.includes(dir));
}

function scoreFileImportance(path: string): number {
  const lower = path.toLowerCase();
  if (lower === 'package.json') return 100;
  if (lower === 'readme.md') return 90;
  if (/^app\/page\.(tsx|jsx|ts|js)$/.test(lower) || /^src\/app\/page\.(tsx|jsx|ts|js)$/.test(lower)) return 88;
  if (/^app\/layout\.(tsx|jsx|ts|js)$/.test(lower) || /^src\/app\/layout\.(tsx|jsx|ts|js)$/.test(lower)) return 82;
  if (/^src\/app\.(tsx|jsx|ts|js|vue)$/.test(lower) || /^src\/main\.(tsx|jsx|ts|js)$/.test(lower)) return 85;
  if (/^index\.html$/.test(lower)) return 80;
  if (/(^|\/)(app|pages)\/.*\/page\.(tsx|jsx|ts|js)$/.test(lower)) return 78;
  if (/(^|\/)pages\/.*\.(tsx|jsx|ts|js)$/.test(lower) && !lower.includes('/api/')) return 75;
  if (/(^|\/)(routes?|router)\.(tsx|jsx|ts|js)$/.test(lower)) return 74;
  if (/(^|\/)components\/.*(nav|header|hero|form|login|auth|checkout|cart|search|modal|dashboard).*\.(tsx|jsx|ts|js|vue|svelte)$/i.test(lower)) {
    return 70;
  }
  if (/(^|\/)api\/.*route\.(ts|js)$/.test(lower)) return 62;
  if (/(^|\/)components\/.*\.(tsx|jsx|vue|svelte)$/.test(lower)) return 55;
  return 10;
}

function extractRoutesFromPaths(paths: string[]): string[] {
  const routes = new Set<string>(['/']);

  for (const filePath of paths) {
    // Next.js App Router: app/**/page.tsx or src/app/**/page.tsx
    const appRouterMatch = filePath.match(/^(?:src\/)?app\/(.+)\/page\.(?:tsx|jsx|ts|js)$/);
    if (appRouterMatch) {
      const cleaned = appRouterMatch[1]
        .split('/')
        .filter((seg) => !seg.startsWith('(') && !seg.startsWith('@'))
        .join('/');
      if (cleaned && !cleaned.includes('[')) {
        routes.add(`/${cleaned}`);
      }
      continue;
    }

    // Next.js / Nuxt Pages Router
    const pagesMatch = filePath.match(/^(?:src\/)?pages\/(.+)\.(?:tsx|jsx|ts|js|vue)$/);
    if (pagesMatch) {
      const raw = pagesMatch[1];
      if (!raw.startsWith('_') && !raw.startsWith('api/') && !raw.includes('[')) {
        const cleaned = raw.replace(/\/index$/, '').replace(/^index$/, '');
        routes.add(cleaned ? `/${cleaned}` : '/');
      }
      continue;
    }

    // SvelteKit routes
    const svelteMatch = filePath.match(/^src\/routes\/(.+)\/\+page\.svelte$/);
    if (svelteMatch) {
      const cleaned = svelteMatch[1].replace(/\([^)]+\)\/?/g, '');
      if (cleaned && !cleaned.includes('[')) {
        routes.add(`/${cleaned}`);
      }
    }
  }

  return Array.from(routes).slice(0, 20);
}

function detectFramework(packageJsonContent: string | undefined, paths: string[]): string {
  if (packageJsonContent) {
    try {
      const pkg = JSON.parse(packageJsonContent) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const deps = { ...pkg.dependencies, ...pkg.devDependencies };
      if (deps.next) return 'Next.js';
      if (deps.nuxt) return 'Nuxt';
      if (deps['@sveltejs/kit'] || deps.svelte) return 'SvelteKit / Svelte';
      if (deps['@angular/core']) return 'Angular';
      if (deps.vue) return 'Vue';
      if (deps.react && deps.vite) return 'React + Vite';
      if (deps.react) return 'React';
      if (deps.astro) return 'Astro';
      if (deps.express) return 'Express / Node.js';
    } catch {
      // Fallback to path heuristics below
    }
  }
  if (paths.some((p) => p.includes('next.config.'))) return 'Next.js';
  if (paths.some((p) => p.includes('vite.config.'))) return 'Vite Web App';
  if (paths.some((p) => p === 'index.html')) return 'Static HTML / JS';
  return 'Web Application';
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, { isMutation: true });
  if (!auth.ok) return auth.response;

  try {
    const body = (await req.json()) as {
      repoUrl?: string;
      branch?: string;
      targetUrl?: string;
    };
    const parsed = parseGitHubRepoUrl(body.repoUrl || '');
    if (!parsed) {
      return NextResponse.json(
        { error: 'Invalid GitHub repository URL. Enter a format like https://github.com/owner/repo or owner/repo.' },
        { status: 400 }
      );
    }

    const { token } = await resolveUserGithubToken(auth.ctx.user, req);

    const githubHeaders: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Verity-QA-Agent',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    if (token) {
      githubHeaders.Authorization = `Bearer ${token}`;
    }

    // 1. Fetch repository metadata
    const repoRes = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}`,
      { headers: githubHeaders, cache: 'no-store' }
    );

    if (repoRes.status === 401) {
      return NextResponse.json(
        { error: 'GitHub authentication failed. Verify your GitHub Personal Access Token in Settings.' },
        { status: 401 }
      );
    }
    if (repoRes.status === 403 || repoRes.status === 429) {
      const remaining = repoRes.headers.get('x-ratelimit-remaining');
      return NextResponse.json(
        {
          error:
            remaining === '0'
              ? 'GitHub API rate limit reached. Add a GitHub Personal Access Token in Settings for 5,000 requests/hour.'
              : 'GitHub access denied. Check repository permissions or your token in Settings.',
        },
        { status: 403 }
      );
    }
    if (repoRes.status === 404) {
      return NextResponse.json(
        {
          error: token
            ? 'Repository not found or your GitHub token does not have read access to it.'
            : 'Repository not found. If this is a private repository, add a GitHub Personal Access Token in Settings.',
        },
        { status: 404 }
      );
    }
    if (!repoRes.ok) {
      return NextResponse.json(
        { error: `GitHub API returned status ${repoRes.status}.` },
        { status: repoRes.status }
      );
    }

    const repoData = (await repoRes.json()) as {
      full_name: string;
      default_branch: string;
      description: string | null;
      homepage: string | null;
      language: string | null;
    };

    const rateLimitRemaining = Number(repoRes.headers.get('x-ratelimit-remaining') ?? '');
    const targetBranch = validateBranchName(body.branch) || validateBranchName(parsed.branch) || repoData.default_branch;

    // 2. Fetch repository file tree
    const treeRes = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/git/trees/${encodeURIComponent(targetBranch)}?recursive=1`,
      { headers: githubHeaders, cache: 'no-store' }
    );

    if (!treeRes.ok) {
      return NextResponse.json(
        { error: `Unable to read file tree for branch "${targetBranch}" (status ${treeRes.status}).` },
        { status: treeRes.status }
      );
    }

    const treeData = (await treeRes.json()) as { tree?: GitTreeItem[] };
    const allBlobs = (treeData.tree || []).filter(
      (item) => item.type === 'blob' && !isSkippedPath(item.path)
    );

    const blobPaths = allBlobs.map((b) => b.path);
    const discoveredRoutes = extractRoutesFromPaths(blobPaths);

    // 3. Pick highest-signal files to fetch content snippets
    const candidateFiles = allBlobs
      .filter((item) => {
        const lower = item.path.toLowerCase();
        const hasAllowedExt = SOURCE_EXTENSIONS.some((ext) => lower.endsWith(ext));
        const withinSize = (item.size ?? 0) < 120_000;
        return hasAllowedExt && withinSize;
      })
      .sort((a, b) => scoreFileImportance(b.path) - scoreFileImportance(a.path))
      .slice(0, 12);

    const fileSnippets: RepoFileSnippet[] = [];
    const snippetResults = await Promise.all(
      candidateFiles.map(async (file) => {
        try {
          const encodedPath = file.path
            .split('/')
            .map((segment) => encodeURIComponent(segment))
            .join('/');
          const fileRes = await fetch(
            `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/contents/${encodedPath}?ref=${encodeURIComponent(targetBranch)}`,
            {
              headers: {
                ...githubHeaders,
                Accept: 'application/vnd.github.raw+json',
              },
              cache: 'no-store',
            }
          );
          if (!fileRes.ok) return null;
          const rawText = await fileRes.text();
          return {
            path: file.path,
            size: file.size ?? rawText.length,
            snippet: rawText.slice(0, 2600),
          } as RepoFileSnippet;
        } catch {
          return null;
        }
      })
    );

    for (const item of snippetResults) {
      if (item) fileSnippets.push(item);
    }

    const pkgSnippet = fileSnippets.find((f) => f.path.toLowerCase() === 'package.json')?.snippet;
    const framework = detectFramework(pkgSnippet, blobPaths);

    const analysis: CodebaseAnalysis = {
      owner: parsed.owner,
      repo: parsed.repo,
      fullName: repoData.full_name,
      branch: targetBranch,
      description: repoData.description || 'No repository description provided.',
      homepage: repoData.homepage || '',
      primaryLanguage: repoData.language || 'TypeScript',
      framework,
      totalFiles: allBlobs.length,
      discoveredRoutes,
      keyFiles: fileSnippets.map((f) => f.path),
      treePreview: blobPaths.slice(0, 80),
      fileSnippets,
      analyzedAt: new Date().toISOString(),
      rateLimitRemaining: Number.isFinite(rateLimitRemaining) ? rateLimitRemaining : undefined,
    };

    const { RepositoryProject } = await getDbModels();
    const existingProject = await RepositoryProject.findOne({
      where: {
        userId: auth.ctx.user.id,
        fullName: analysis.fullName,
      },
    });

    const resolvedTargetUrl =
      body.targetUrl?.trim() ||
      existingProject?.targetUrl ||
      (analysis.homepage
        ? analysis.homepage.startsWith('http')
          ? analysis.homepage
          : `https://${analysis.homepage}`
        : '');

    let projectId: string;
    if (existingProject) {
      await existingProject.update({
        branch: analysis.branch,
        targetUrl: resolvedTargetUrl,
        analysisJson: analysis,
        analyzedAt: new Date(analysis.analyzedAt),
      });
      projectId = existingProject.id;
    } else {
      const created = await RepositoryProject.create({
        userId: auth.ctx.user.id,
        fullName: analysis.fullName,
        owner: analysis.owner,
        repo: analysis.repo,
        branch: analysis.branch,
        targetUrl: resolvedTargetUrl,
        analysisJson: analysis,
        analyzedAt: new Date(analysis.analyzedAt),
      });
      projectId = created.id;
    }

    return NextResponse.json({ analysis, projectId, targetUrl: resolvedTargetUrl });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error analyzing GitHub repository.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
