import { NextRequest, NextResponse } from 'next/server';
import { hashPassword } from '@/lib/crypto';
import { isDatabaseConfigured } from '@/lib/db';
import { getDbModels } from '@/lib/models';
import { attachSessionCookie, createUserSession, serializeUser } from '@/lib/auth';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: NextRequest) {
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json(
        { error: 'DATABASE_URL is not configured in Settings > Secrets.' },
        { status: 503 }
      );
    }

    const body = (await req.json()) as {
      name?: string;
      email?: string;
      password?: string;
    };

    const name = (body.name || '').trim();
    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';

    if (name.length < 2 || name.length > 100) {
      return NextResponse.json(
        { error: 'Please enter your name (2 to 100 characters).' },
        { status: 400 }
      );
    }
    if (!EMAIL_RE.test(email) || email.length > 250) {
      return NextResponse.json(
        { error: 'Please enter a valid email address.' },
        { status: 400 }
      );
    }
    if (password.length < 8 || password.length > 128) {
      return NextResponse.json(
        { error: 'Password must be at least 8 characters long.' },
        { status: 400 }
      );
    }

    const { User, UserSetting } = await getDbModels();

    const existing = await User.findOne({ where: { email } });
    if (existing) {
      return NextResponse.json(
        { error: 'An account with this email already exists. Please sign in.' },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(password);
    const user = await User.create({
      name,
      email,
      passwordHash,
    });

    await UserSetting.create({
      userId: user.id,
      defaultTargetUrl: '',
      viewportWidth: 1280,
      viewportHeight: 800,
      stepTimeoutMs: 12000,
      captureStepScreenshots: true,
    });

    const token = await createUserSession(user.id);
    const response = NextResponse.json(
      { token, user: serializeUser(user) },
      { status: 201 }
    );
    attachSessionCookie(response, token);
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to create account.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
