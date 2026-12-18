import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { Op } from 'sequelize';
import { decryptSecret, sha256Hex } from './crypto';
import { getDbModels, type UserInstance } from './models';
import { isAllowedRequestOrigin, isHttpsApp } from './oauth';
import type { AuthUser } from './types';

export const SESSION_COOKIE_NAME = 'verity_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface AuthContext {
  user: UserInstance;
  tokenHash: string;
  viaCookie: boolean;
}

export function serializeUser(user: UserInstance): AuthUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    githubConnected: Boolean(user.githubAccessTokenEnc),
    githubUsername: user.githubUsername || null,
    githubAvatarUrl: user.githubAvatarUrl || null,
  };
}

export async function createUserSession(userId: string): Promise<string> {
  const { UserSession } = await getDbModels();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await UserSession.create({
    userId,
    tokenHash,
    expiresAt,
  });

  // Opportunistic cleanup of expired sessions for this user
  await UserSession.destroy({
    where: {
      userId,
      expiresAt: { [Op.lt]: new Date() },
    },
  }).catch(() => {});

  return rawToken;
}

export function attachSessionCookie(response: NextResponse, rawToken: string): void {
  const secure = isHttpsApp();
  response.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path: '/',
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export function clearSessionCookie(response: NextResponse): void {
  const secure = isHttpsApp();
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path: '/',
    maxAge: 0,
  });
}

export async function getAuthenticatedContext(req: NextRequest): Promise<AuthContext | null> {
  const authHeader = req.headers.get('authorization');
  let rawToken: string | undefined;
  let viaCookie = false;

  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    rawToken = authHeader.slice(7).trim();
  } else {
    rawToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    viaCookie = Boolean(rawToken);
  }

  if (!rawToken || rawToken.length < 32) return null;

  const { User, UserSession } = await getDbModels();
  const tokenHash = sha256Hex(rawToken);

  const session = await UserSession.findOne({
    where: {
      tokenHash,
      expiresAt: { [Op.gt]: new Date() },
    },
  });

  if (!session) return null;

  const user = await User.findByPk(session.userId);
  if (!user) return null;

  return { user, tokenHash, viaCookie };
}

export async function requireAuth(
  req: NextRequest,
  options?: { isMutation?: boolean }
): Promise<{ ok: true; ctx: AuthContext } | { ok: false; response: NextResponse }> {
  let ctx: AuthContext | null = null;
  try {
    ctx = await getAuthenticatedContext(req);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Database connection unavailable.';
    return {
      ok: false,
      response: NextResponse.json({ error: message }, { status: 503 }),
    };
  }

  if (!ctx) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Authentication required. Please sign in.' }, { status: 401 }),
    };
  }

  // Enforce strict Origin validation when mutating via SameSite=None cookie without Bearer token
  if (options?.isMutation && ctx.viaCookie) {
    const origin = req.headers.get('origin');
    if (!isAllowedRequestOrigin(origin)) {
      return {
        ok: false,
        response: NextResponse.json({ error: 'Forbidden origin for cookie mutation.' }, { status: 403 }),
      };
    }
  }

  return { ok: true, ctx };
}

export async function resolveUserGithubToken(
  user: UserInstance,
  req?: NextRequest
): Promise<{ token: string; source: 'oauth' | 'pat' | 'env' | 'none' }> {
  // 1. Prefer connected GitHub OAuth token stored encrypted in PostgreSQL
  const oauthToken = decryptSecret(user.githubAccessTokenEnc);
  if (oauthToken) {
    return { token: oauthToken, source: 'oauth' };
  }

  // 2. Fallback to request header PAT
  const headerToken = req?.headers.get('x-github-token')?.trim();
  if (headerToken) {
    return { token: headerToken, source: 'pat' };
  }

  // 3. Fallback to encrypted PAT stored in user_settings
  const { UserSetting } = await getDbModels();
  const setting = await UserSetting.findOne({ where: { userId: user.id } });
  const savedPat = decryptSecret(setting?.githubPatEnc);
  if (savedPat) {
    return { token: savedPat, source: 'pat' };
  }

  // 4. Optional server env default
  const envToken = process.env['GITHUB_TOKEN']?.trim();
  if (envToken) {
    return { token: envToken, source: 'env' };
  }

  return { token: '', source: 'none' };
}

export async function resolveUserBrowserbaseCreds(
  user: UserInstance,
  req?: NextRequest
): Promise<{ apiKey: string; projectId: string }> {
  const headerKey = req?.headers.get('x-browserbase-api-key')?.trim() || '';
  const headerProject = req?.headers.get('x-browserbase-project-id')?.trim() || '';

  if (headerKey && headerProject) {
    return { apiKey: headerKey, projectId: headerProject };
  }

  const { UserSetting } = await getDbModels();
  const setting = await UserSetting.findOne({ where: { userId: user.id } });
  const dbKey = decryptSecret(setting?.browserbaseApiKeyEnc);
  const dbProject = setting?.browserbaseProjectId?.trim() || '';

  return {
    apiKey: headerKey || dbKey || process.env['BROWSERBASE_API_KEY']?.trim() || '',
    projectId: headerProject || dbProject || process.env['BROWSERBASE_PROJECT_ID']?.trim() || '',
  };
}
