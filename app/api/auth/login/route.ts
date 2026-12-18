import { NextRequest, NextResponse } from 'next/server';
import { verifyPassword } from '@/lib/crypto';
import { isDatabaseConfigured } from '@/lib/db';
import { getDbModels } from '@/lib/models';
import { attachSessionCookie, createUserSession, serializeUser } from '@/lib/auth';

export async function POST(req: NextRequest) {
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json(
        { error: 'DATABASE_URL is not configured in Settings > Secrets.' },
        { status: 503 }
      );
    }

    const body = (await req.json()) as {
      email?: string;
      password?: string;
    };

    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Email and password are required.' },
        { status: 400 }
      );
    }

    const { User } = await getDbModels();

    const user = await User.findOne({ where: { email } });
    if (!user) {
      return NextResponse.json(
        { error: 'Invalid email or password.' },
        { status: 401 }
      );
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      return NextResponse.json(
        { error: 'Invalid email or password.' },
        { status: 401 }
      );
    }

    const token = await createUserSession(user.id);
    const response = NextResponse.json({ token, user: serializeUser(user) });
    attachSessionCookie(response, token);
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to sign in.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
