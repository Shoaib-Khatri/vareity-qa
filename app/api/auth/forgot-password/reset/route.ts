import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { Op } from 'sequelize';
import { hashPassword, sha256Hex } from '@/lib/crypto';
import { isDatabaseConfigured } from '@/lib/db';
import { getDbModels } from '@/lib/models';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HEX_TOKEN_RE = /^[a-f0-9]{64}$/i;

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
      resetToken?: string;
      newPassword?: string;
    };

    const email = (body.email || '').trim().toLowerCase();
    const resetToken = (body.resetToken || '').trim();
    const newPassword = body.newPassword || '';

    if (!EMAIL_RE.test(email) || email.length > 250) {
      return NextResponse.json(
        { error: 'A valid email address is required.' },
        { status: 400 }
      );
    }

    if (!HEX_TOKEN_RE.test(resetToken)) {
      return NextResponse.json(
        { error: 'Your reset session is invalid or expired. Please verify a new code.' },
        { status: 400 }
      );
    }

    if (newPassword.length < 8 || newPassword.length > 128) {
      return NextResponse.json(
        { error: 'New password must be between 8 and 128 characters.' },
        { status: 400 }
      );
    }

    const { User, UserSession, PasswordResetRecord } = await getDbModels();

    const record = await PasswordResetRecord.findOne({
      where: {
        email,
        usedAt: null,
        resetTokenHash: { [Op.ne]: null },
        expiresAt: { [Op.gt]: new Date() },
      },
      order: [['createdAt', 'DESC']],
    });

    if (!record || !record.resetTokenHash) {
      return NextResponse.json(
        { error: 'Your reset session has expired. Please request a new verification code.' },
        { status: 400 }
      );
    }

    const candidateHash = sha256Hex(`${record.userId}:${resetToken}`);
    if (!timingSafeHexEqual(candidateHash, record.resetTokenHash)) {
      return NextResponse.json(
        { error: 'Invalid password reset token. Please restart the reset process.' },
        { status: 400 }
      );
    }

    const user = await User.findByPk(record.userId);
    if (!user) {
      return NextResponse.json(
        { error: 'Account could not be found.' },
        { status: 404 }
      );
    }

    const nextPasswordHash = await hashPassword(newPassword);

    await user.update({ passwordHash: nextPasswordHash });
    await record.update({ usedAt: new Date() });

    // Revoke all existing sessions after a password reset
    await UserSession.destroy({
      where: { userId: user.id },
    });

    return NextResponse.json({
      ok: true,
      message: 'Your password has been updated. You can now sign in with your new password.',
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to reset password.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
