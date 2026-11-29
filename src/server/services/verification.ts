/**
 * Phone OTP (docs/12 §2.2) and email verification (docs/12 §2.3).
 * OTP: 6 digits CSPRNG, 5-min expiry, max 5 attempts, single use, stored as HMAC, rate-limited per phone + IP.
 * Email: random 32-byte single-use token, stored hashed, 24h, bound to user + email.
 */
import { randomInt } from 'node:crypto';
import { tenantDb, tenantTx } from '../db/prisma';
import { hmac, safeEqual } from '../security/crypto';
import { limit } from '../security/rate-limit';
import { newToken, sha256 } from '../auth/tokens';
import { notify } from './notifications';
import { channelFor } from '../messaging/channels';
import { DomainError } from '../core/errors';
import { audit } from '../audit/audit';

const OTP_TTL_MS = 5 * 60_000;
const OTP_MAX_ATTEMPTS = 5;

export async function sendPhoneOtp(academyId: string, phone: string, purpose: 'verify_phone' | 'reset', meta: { ip?: string | null } = {}, opts: { deliver?: (code: string) => Promise<void> } = {}) {
  if ((await limit(academyId, 'otpSendPhone', phone)).limited || (await limit(academyId, 'otpSendIp', meta.ip ?? 'na')).limited) throw new DomainError('rateLimited', {}, 429);
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const db = tenantDb(academyId);
  // invalidate older open challenges for the same phone/purpose
  await db.otpChallenge.updateMany({ where: { phone, purpose, usedAt: null }, data: { usedAt: new Date() } });
  await db.otpChallenge.create({ data: { phone, purpose, codeHmac: hmac(code, `${academyId}:otp:${phone}`), expiresAt: new Date(Date.now() + OTP_TTL_MS) } });
  // OTPs are delivered directly (time-critical) via the channel with breaker/timeouts; failure surfaces to caller.
  await (opts.deliver ? opts.deliver(code) : channelFor('sms').send({ to: phone, text: `Your verification code: ${code}` }));
}

export async function verifyPhoneOtp(academyId: string, phone: string, purpose: 'verify_phone' | 'reset', code: string): Promise<boolean> {
  return tenantTx(academyId, async (tx) => {
    const ch = await tx.otpChallenge.findFirst({ where: { phone, purpose, usedAt: null }, orderBy: { createdAt: 'desc' } });
    if (!ch || ch.expiresAt < new Date() || ch.attempts >= OTP_MAX_ATTEMPTS) return false;
    const ok = /^\d{6}$/.test(code) && safeEqual(ch.codeHmac, hmac(code, `${academyId}:otp:${phone}`));
    await tx.otpChallenge.update({ where: { id: ch.id }, data: ok ? { usedAt: new Date(), attempts: { increment: 1 } } : { attempts: { increment: 1 } } });
    return ok;
  });
}

/** Mark a user's phone verified after a successful OTP. */
export async function confirmUserPhone(academyId: string, userId: string, code: string) {
  return tenantTx(academyId, async (tx) => {
    const u = await tx.user.findFirstOrThrow({ where: { id: userId } });
    if (!u.phone) throw new DomainError('validation');
    if (!(await verifyPhoneOtp(academyId, u.phone, 'verify_phone', code))) return false;
    await tx.user.update({ where: { id: userId }, data: { phoneVerifiedAt: new Date() } });
    await audit(tx, { actor: { id: u.id, role: u.role }, module: 'users', action: 'phone.verified', entityType: 'User', entityId: u.id });
    return true;
  });
}

export async function sendEmailVerification(academyId: string, userId: string, appUrl: string, locale: string) {
  return tenantTx(academyId, async (tx) => {
    const u = await tx.user.findFirstOrThrow({ where: { id: userId } });
    if (!u.email) throw new DomainError('validation');
    const token = newToken();
    await tx.emailVerification.create({ data: { id: sha256(token), userId, email: u.email, expiresAt: new Date(Date.now() + 24 * 3600_000) } });
    await notify(tx, { userId, type: 'email.verify', title: 'email.verify', channels: ['email'], data: { link: `${appUrl}/${locale}/verify-email?token=${token}` } });
    return token;
  });
}

export async function confirmEmail(academyId: string, token: string) {
  return tenantTx(academyId, async (tx) => {
    const row = await tx.emailVerification.findFirst({ where: { id: sha256(token) } });
    if (!row || row.usedAt || row.expiresAt < new Date()) return false;
    const u = await tx.user.findFirst({ where: { id: row.userId } });
    if (!u || u.email !== row.email) return false; // email changed since → token no longer valid
    await tx.emailVerification.update({ where: { id: row.id }, data: { usedAt: new Date() } });
    await tx.user.update({ where: { id: u.id }, data: { emailVerifiedAt: new Date() } });
    return true;
  });
}
