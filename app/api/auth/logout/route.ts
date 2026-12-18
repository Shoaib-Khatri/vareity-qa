import { NextRequest, NextResponse } from 'next/server';
import { clearSessionCookie, getAuthenticatedContext } from '@/lib/auth';
import { isDatabaseConfigured } from '@/lib/db';
import { getDbModels } from '@/lib/models';
import { isAllowedRequestOrigin } from '@/lib/oauth';

export async function POST(req: NextRequest) {
  try {
    if (isDatabaseConfigured()) {
      const ctx = await getAuthenticatedContext(req);
      if (ctx) {
        if (ctx.viaCookie && !isAllowedRequestOrigin(req.headers.get('origin'))) {
          return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
        }
        const { UserSession } = await getDbModels();
        await UserSession.destroy({ where: { tokenHash: ctx.tokenHash } });
      }
    }

    const response = NextResponse.json({ ok: true });
    clearSessionCookie(response);
    return response;
  } catch {
    const response = NextResponse.json({ ok: true });
    clearSessionCookie(response);
    return response;
  }
}
