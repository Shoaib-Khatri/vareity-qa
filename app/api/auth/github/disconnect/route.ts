import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, serializeUser } from '@/lib/auth';

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, { isMutation: true });
  if (!auth.ok) return auth.response;

  await auth.ctx.user.update({
    githubAccessTokenEnc: null,
    githubUsername: null,
    githubAvatarUrl: null,
  });

  return NextResponse.json({ ok: true, user: serializeUser(auth.ctx.user) });
}
