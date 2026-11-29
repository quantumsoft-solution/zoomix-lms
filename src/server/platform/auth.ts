/**
 * Platform (QuantumSoft) authentication — separate identity store & session table (DECISIONS D23).
 * Mandatory TOTP: a session is unusable until the second factor is verified.
 */
import { rootPrisma } from '../db/prisma';
import { verifyPassword } from '../auth/password';
import { newToken, sha256 } from '../auth/tokens';
import { decryptField } from '../security/crypto';
import { verifyTotp } from '../security/totp';
import { isLimited, recordFailure, limit } from '../security/rate-limit';
import { log } from '../observability/logger';

export const PLATFORM_COOKIE = 'zmx_platform';
const DUMMY = '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0$1nE0QhH2v6oYq0b8qkqgVv8Z0m1n0R0O2r9J1zv6f7M';
const IDLE_MS = 30 * 60_000;
const ABS_MS = 8 * 3600_000;

export async function platformLogin(email: string, password: string, meta: { ip?: string | null; userAgent?: string | null }) {
  const key = sha256(email.trim().toLowerCase());
  if ((await limit('platform', 'loginIp', meta.ip ?? 'na')).limited || (await isLimited('platform', 'loginAccount', key))) return { ok: false as const, error: 'rateLimited' };
  const u = await rootPrisma.platformUser.findUnique({ where: { email: email.trim().toLowerCase() } });
  const ok = await verifyPassword(u?.passwordHash ?? DUMMY, password);
  if (!u || !ok || !u.isActive || (u.lockedUntil && u.lockedUntil > new Date())) {
    await recordFailure('platform', 'loginAccount', key);
    if (u && !ok) {
      const failed = u.failedLoginCount + 1;
      await rootPrisma.platformUser.update({ where: { id: u.id }, data: { failedLoginCount: failed >= 5 ? 0 : failed, lockedUntil: failed >= 5 ? new Date(Date.now() + 15 * 60_000) : null } });
    }
    log.security('platform.failed_login', { ip: meta.ip });
    return { ok: false as const, error: 'invalid' };
  }
  const token = newToken();
  await rootPrisma.platformSession.create({ data: { id: sha256(token), platformUserId: u.id, expiresAt: new Date(Date.now() + ABS_MS), twoFactorPending: true, ip: meta.ip, userAgent: meta.userAgent?.slice(0, 300) } });
  await rootPrisma.platformUser.update({ where: { id: u.id }, data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() } });
  return { ok: true as const, token };
}

export async function resolvePlatformSession(token: string | undefined | null) {
  if (!token || token.length > 200) return null;
  const s = await rootPrisma.platformSession.findUnique({ where: { id: sha256(token) }, include: { user: true } });
  if (!s) return null;
  const now = Date.now();
  if (s.expiresAt.getTime() < now || now - s.lastSeenAt.getTime() > IDLE_MS || !s.user.isActive) {
    await rootPrisma.platformSession.deleteMany({ where: { id: s.id } });
    return null;
  }
  if (now - s.lastSeenAt.getTime() > 60_000) await rootPrisma.platformSession.updateMany({ where: { id: s.id }, data: { lastSeenAt: new Date() } });
  return { sessionId: s.id, twoFactorPending: s.twoFactorPending, user: { id: s.user.id, email: s.user.email, nameAr: s.user.nameAr, nameEn: s.user.nameEn, role: 'PLATFORM_ADMIN' as const } };
}

/** Verify the platform user's TOTP (login second factor and inline step-up for sensitive actions). */
export async function verifyPlatformTotp(userId: string, code: string): Promise<boolean> {
  if (await isLimited('platform', 'loginAccount', `2fa:${userId}`)) return false;
  const u = await rootPrisma.platformUser.findUniqueOrThrow({ where: { id: userId } });
  if (!u.totpSecretEnc) return false;
  const step = verifyTotp(decryptField(u.totpSecretEnc), code.trim(), u.totpLastStep);
  if (step == null) {
    await recordFailure('platform', 'loginAccount', `2fa:${userId}`);
    return false;
  }
  await rootPrisma.platformUser.update({ where: { id: userId }, data: { totpLastStep: step } });
  return true;
}

export async function completePlatform2fa(sessionId: string, userId: string, code: string) {
  if (!(await verifyPlatformTotp(userId, code))) return null;
  const s = await rootPrisma.platformSession.findUniqueOrThrow({ where: { id: sessionId } });
  const token = newToken();
  await rootPrisma.$transaction([
    rootPrisma.platformSession.create({ data: { id: sha256(token), platformUserId: userId, expiresAt: s.expiresAt, twoFactorPending: false, ip: s.ip, userAgent: s.userAgent } }),
    rootPrisma.platformSession.delete({ where: { id: sessionId } }),
  ]);
  return token;
}

export async function platformLogout(token: string | undefined | null) {
  if (token) await rootPrisma.platformSession.deleteMany({ where: { id: sha256(token) } });
}
