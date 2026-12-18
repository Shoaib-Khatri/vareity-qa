import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { Op } from 'sequelize';
import { sha256Hex } from '@/lib/crypto';
import { isDatabaseConfigured } from '@/lib/db';
import { getDbModels } from '@/lib/models';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_RE = /^\d{6}$/;
const MAX_OTP_ATTEMPTS = 5;
const RESET_TOKEN_TTL_MS = 10 * 60 * 1000; // 10 minutes

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    const bufA = Buffer.from(a, 'hex');
    const bufB = Buffer.from(b, 'hex');
    return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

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
      otp?: string;
    };

    const email = (body.email || '').trim().toLowerCase();
    const otp = (body.otp || '').trim();

    if (!EMAIL_RE.test(email) || email.length > 250) {
      return NextResponse.json(
        { error: 'Please enter a valid email address.' },
        { status: 400 }
      );
    }

    if (!OTP_RE.test(otp)) {
      return NextResponse.json(
        { error: 'Please enter the 6-digit verification code.' },
        { status: 400 }
      );
    }

    const { PasswordResetRecord } = await getDbModels();

    const record = await PasswordResetRecord.findOne({
      where: {
        email,
        usedAt: null,
        expiresAt: { [Op.gt]: new Date() },
      },
      order: [['createdAt', 'DESC']],
    });

    if (!record) {
      return NextResponse.json(
        { error: 'Invalid or expired verification code. Please request a new one.' },
        { status: 400 }
      );
    }

    if (record.attempts >= MAX_OTP_ATTEMPTS) {
      await record.update({ usedAt: new Date() });
      return NextResponse.json(
        { error: 'Too many failed attempts. Please request a new verification code.' },
        { status: 429 }
      );
    }

    const candidateHash = sha256Hex(`${record.userId}:${otp}`);
    const isMatch = timingSafeHexEqual(candidateHash, record.otpHash);

    if (!isMatch) {
      const nextAttempts = record.attempts + 1;
      await record.update({
        attempts: nextAttempts,
        ...(nextAttempts >= MAX_OTP_ATTEMPTS ? { usedAt: new Date() } : {}),
      });
      return NextResponse.json(
        { error: 'Invalid or expired verification code.' },
        { status: 400 }
      );
    }

    // Issue a one-time high-entropy reset token required for the final password update step
    const resetToken = crypto.randomBytes(32).toString('hex');
    const resetTokenHash = sha256Hex(`${record.userId}:${resetToken}`);

    await record.update({
      resetTokenHash,
      expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
    });

    return NextResponse.json({
      ok: true,
      resetToken,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to verify code.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
