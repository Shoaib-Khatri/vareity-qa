const GITHUB_SEGMENT_RE = /^[a-zA-Z0-9._-]{1,100}$/;
const BRANCH_RE = /^[a-zA-Z0-9._/-]{1,120}$/;

export interface ParsedGitHubRepo {
  owner: string;
  repo: string;
  branch?: string;
}

export function parseGitHubRepoUrl(input: string): ParsedGitHubRepo | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Support shorthand "owner/repo"
  if (!trimmed.includes('://') && !trimmed.startsWith('github.com')) {
    const parts = trimmed.replace(/^\/+|\/+$/g, '').split('/');
    if (parts.length >= 2) {
      const owner = parts[0];
      const repo = parts[1].replace(/\.git$/i, '');
      if (GITHUB_SEGMENT_RE.test(owner) && GITHUB_SEGMENT_RE.test(repo)) {
        return { owner, repo };
      }
    }
    return null;
  }

  let url: URL;
  try {
    const normalized = trimmed.startsWith('http://') || trimmed.startsWith('https://')
      ? trimmed
      : `https://${trimmed}`;
    url = new URL(normalized);
  } catch {
    return null;
  }

  const hostname = url.hostname.toLowerCase();
  if (hostname !== 'github.com' && hostname !== 'www.github.com') {
    return null;
  }

  const segments = url.pathname.split('/').filter(Boolean);
  if (segments.length < 2) return null;

  const owner = segments[0];
  const repo = segments[1].replace(/\.git$/i, '');
  if (!GITHUB_SEGMENT_RE.test(owner) || !GITHUB_SEGMENT_RE.test(repo)) {
    return null;
  }

  let branch: string | undefined;
  if (segments[2] === 'tree' && segments[3]) {
    const candidate = segments.slice(3).join('/');
    if (BRANCH_RE.test(candidate)) {
      branch = candidate;
    }
  }

  return { owner, repo, branch };
}

export function validateBranchName(branch: string | undefined): string | undefined {
  if (!branch) return undefined;
  const trimmed = branch.trim();
  if (!trimmed) return undefined;
  if (!BRANCH_RE.test(trimmed) || trimmed.includes('..')) {
    return undefined;
  }
  return trimmed;
}

function isPrivateIpv4(host: string): boolean {
  const parts = host.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

export function validateExternalTargetUrl(rawUrl: string): { valid: true; url: string } | { valid: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'Target application URL is required for cloud browser execution.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Please enter a valid URL starting with https:// or http://.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, error: 'Only http:// and https:// URLs are supported.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: 'URLs containing embedded credentials are not allowed.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (
    host === 'localhost' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('fe80') ||
    isPrivateIpv4(host)
  ) {
    return {
      valid: false,
      error: 'Cloud browsers cannot reach localhost or private network addresses. Provide a publicly accessible staging or production URL.',
    };
  }

  return { valid: true, url: parsed.toString() };
}

export function isTrustedBrowserbaseUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'browserbase.com' || host.endsWith('.browserbase.com');
  } catch {
    return false;
  }
}

export function sanitizeSessionId(sessionId: string): string | null {
  const trimmed = sessionId.trim();
  if (/^[a-zA-Z0-9_-]{8,128}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}
