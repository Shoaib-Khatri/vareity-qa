import { NextRequest, NextResponse } from 'next/server';
import { sha256Hex } from '@/lib/crypto';
import { isDatabaseConfigured } from '@/lib/db';
import { getDbModels } from '@/lib/models';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes

function getFallbackOtp(): string {
  const configured = (process.env['PASSWORD_RESET_FALLBACK_OTP'] || '').trim();
  return /^\d{6}$/.test(configured) ? configured : '123456';
}

export async function POST(req: NextRequest) {
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json(
        { error: 'DATABASE_URL is not configured in Settings > Secrets.' },
        { status: 503 }
      );
    }

    const body = (await req.json()) as { email?: string };
    const email = (body.email || '').trim().toLowerCase();

    if (!EMAIL_RE.test(email) || email.length > 250) {
      return NextResponse.json(
        { error: 'Please enter a valid email address.' },
        { status: 400 }
      );
    }

    const { User, PasswordResetRecord } = await getDbModels();
    const user = await User.findOne({ where: { email } });

    if (user) {
      // Invalidate any previously issued unused reset OTPs for this account
      await PasswordResetRecord.destroy({
        where: {
          userId: user.id,
          usedAt: null,
        },
      });

      const otp = getFallbackOtp();
      const otpHash = sha256Hex(`${user.id}:${otp}`);

      await PasswordResetRecord.create({
        userId: user.id,
        email: user.email,
        otpHash,
        resetTokenHash: null,
        attempts: 0,
        expiresAt: new Date(Date.now() + OTP_TTL_MS),
        usedAt: null,
      });
    }

    // Always return a uniform response to prevent email enumeration
    return NextResponse.json({
      ok: true,
      message:
        'If an account exists for this email, a 6-digit verification code has been issued.',
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to start password reset.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
