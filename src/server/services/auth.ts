/**
 * Authentication service (docs/12 §2). Tenant-aware: every function runs inside one academy's RLS context,
 * so a session token minted on academy A cannot be resolved on academy B (docs/15 §3).
 */
import type { Tx } from '../db/prisma';
import { notify } from './notifications';
import { securitySignal } from '../security/alerts';
import type { Role as DbRole } from '@prisma/client';
import { hash as argonHash, verify as argonVerify } from '@node-rs/argon2';
import { tenantDb, tenantTx, type Db } from '../db/prisma';
import { hashPassword, passwordPolicyErrors, verifyPassword } from '../auth/password';
import { newToken, sha256 } from '../auth/tokens';
import { getSettings } from '../settings';
import { audit } from '../audit/audit';
import type { SessionUser } from '../auth/permissions';
import type { RequestMeta } from '../ctx';
import { isBreachedPassword } from '../security/breached';
import { isLimited, limit, recordFailure } from '../security/rate-limit';
import { decryptField, encryptField } from '../security/crypto';
import { generateRecoveryCodes, generateTotpSecret, verifyTotp } from '../security/totp';
import { log } from '../observability/logger';

const DUMMY_HASH = '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0$1nE0QhH2v6oYq0b8qkqgVv8Z0m1n0R0O2r9J1zv6f7M';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type LoginNext = 'app' | 'totp' | 'enrollTotp' | 'changePassword';
export type LoginResult =
  | { ok: true; token: string; next: LoginNext; user: { id: string; role: DbRole; locale: string } }
  | { ok: false; error: 'invalid' | 'locked' | 'rateLimited'; lockedUntil?: Date };

export function normalizeIdentifier(id: string): { email: string } | { phone: string } {
  const v = id.trim().toLowerCase();
  if (v.includes('@')) return { email: v };
  let phone = v.replace(/[^\d+]/g, '');
  if (phone.startsWith('+20')) phone = '0' + phone.slice(3);
  if (phone.startsWith('0020')) phone = '0' + phone.slice(4);
  return { phone };
}

/** Roles that must use 2FA in this academy (ADMIN & MANAGER always — docs/12 §2.4). */
export function requires2fa(role: DbRole, configured: string[]): boolean {
  return role === 'ADMIN' || role === 'MANAGER' || configured.includes(role);
}

/** Progressive delay after the 3rd failure: 2^(n-3) s, capped at 8 s (docs/12 §2.1). */
export function progressiveDelayMs(failedCount: number): number {
  if (failedCount < 3) return 0;
  return Math.min(8000, 1000 * 2 ** (failedCount - 3));
}

export async function login(
  academyId: string,
  identifier: string,
  password: string,
  meta: RequestMeta = {},
  opts: { delay?: (ms: number) => Promise<void> } = {},
): Promise<LoginResult> {
  const delay = opts.delay ?? sleep;
  const ident = normalizeIdentifier(identifier);
  const identKey = 'email' in ident ? ident.email : ident.phone;
  const acctKey = sha256(identKey);
  if ((await limit(academyId, 'loginIp', meta.ip ?? 'na')).limited || (await isLimited(academyId, 'loginAccount', acctKey))) {
    log.security('auth.rate_limited', { academyId, requestId: meta.requestId });
    return { ok: false, error: 'rateLimited' };
  }
  const db = tenantDb(academyId);
  const settings = await getSettings(db, academyId);
  const user = await db.user.findFirst({ where: { academyId, ...ident, deletedAt: null } });
  if (!user) {
    await verifyPassword(DUMMY_HASH, password); // equalize timing (no user enumeration)
    await recordFailure(academyId, 'loginAccount', acctKey);
    return { ok: false, error: 'invalid' };
  }
  await delay(progressiveDelayMs(user.failedLoginCount));
  const ok = await verifyPassword(user.passwordHash, password);
  const lockedNow = user.lockedUntil && user.lockedUntil > new Date();
  if (lockedNow) {
    // Reveal lock only after a correct password (docs/12 §2.1)
    return ok ? { ok: false, error: 'locked', lockedUntil: user.lockedUntil! } : { ok: false, error: 'invalid' };
  }
  if (!ok) {
    await recordFailure(academyId, 'loginAccount', acctKey);
    const failed = user.failedLoginCount + 1;
    const lock = failed >= settings['security.lockoutThreshold'];
    const lockedUntil = lock ? new Date(Date.now() + settings['security.lockoutMinutes'] * 60_000) : null;
    await tenantTx(academyId, async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { failedLoginCount: lock ? 0 : failed, lockedUntil } });
      if (lock) await audit(tx, { actor: null, module: 'auth', action: 'lockout', entityType: 'User', entityId: user.id, meta });
    });
    log.security(lock ? 'auth.lockout' : 'auth.failed_login', { academyId, userId: user.id, requestId: meta.requestId });
    await securitySignal('failedLogins', academyId, 'tenant');
    return { ok: false, error: 'invalid' };
  }
  if (!user.isActive) return { ok: false, error: 'invalid' }; // generic (docs/12 §2.1)

  const need2fa = requires2fa(user.role, settings['security.require2faRoles']);
  const twoFactorPending = Boolean(user.totpEnabledAt) || need2fa;
  const next: LoginNext = user.totpEnabledAt ? 'totp' : need2fa ? 'enrollTotp' : user.mustChangePassword && !user.isDemo ? 'changePassword' : 'app';
  const token = newToken();
  await tenantTx(academyId, async (tx) => {
    await tx.authSession.create({
      data: {
        id: sha256(token),
        userId: user.id,
        expiresAt: new Date(Date.now() + settings['security.absoluteTimeoutHours'] * 3600_000),
        absoluteExpiresAt: new Date(Date.now() + settings['security.absoluteTimeoutHours'] * 3600_000),
        twoFactorPending,
        ip: meta.ip ?? null,
        userAgent: meta.userAgent?.slice(0, 300) ?? null,
      },
    });
    await tx.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() } });
  });
  return { ok: true, token, next, user: { id: user.id, role: user.role, locale: user.locale } };
}

export interface ResolvedSession {
  sessionId: string;
  twoFactorPending: boolean;
  stepUpAt: Date | null;
  user: SessionUser & {
    mustChangePassword: boolean;
    email: string | null;
    branchCode: string | null;
    totpEnabled: boolean;
    requires2fa: boolean;
    impersonationGrantId: string | null;
  };
}

/** Resolve a raw cookie token inside the academy's RLS context; enforces idle + absolute timeouts. */
export async function resolveSession(academyId: string, token: string | undefined | null): Promise<ResolvedSession | null> {
  if (!token || token.length > 200) return null;
  const db = tenantDb(academyId);
  const id = sha256(token);
  const s = await db.authSession.findFirst({
    where: { id, academyId },
    include: {
      user: {
        include: {
          studentProfile: { select: { id: true, nameAr: true, nameEn: true } },
          instructorProfile: { select: { nameAr: true, nameEn: true } },
          staffProfile: { select: { nameAr: true, nameEn: true } },
          branch: { select: { code: true } },
        },
      },
    },
  });
  if (!s) return null;
  const settings = await getSettings(db, academyId);
  const idleMs = settings['security.sessionTimeoutMinutes'] * 60_000;
  const now = Date.now();
  const absolute = (s.absoluteExpiresAt ?? s.expiresAt).getTime();
  if (absolute < now || now - s.lastSeenAt.getTime() > idleMs) {
    await db.authSession.deleteMany({ where: { id } });
    return null;
  }
  const u = s.user;
  if (!u.isActive || u.deletedAt || (u.lockedUntil && u.lockedUntil.getTime() > now)) return null;
  if (now - s.lastSeenAt.getTime() > 60_000) {
    await db.authSession.updateMany({ where: { id }, data: { lastSeenAt: new Date() } });
  }
  const profile = u.studentProfile ?? u.instructorProfile ?? u.staffProfile;
  return {
    sessionId: id,
    twoFactorPending: s.twoFactorPending,
    stepUpAt: s.stepUpAt,
    user: {
      id: u.id,
      academyId: u.academyId,
      role: u.role,
      branchId: u.branchId,
      branchCode: u.branch?.code ?? null,
      supervisesAll: u.supervisesAll,
      studentId: u.studentProfile?.id ?? null,
      nameAr: profile?.nameAr ?? u.email ?? '',
      nameEn: profile?.nameEn ?? u.email ?? '',
      locale: u.locale,
      email: u.email,
      mustChangePassword: u.mustChangePassword && !u.isDemo,
      totpEnabled: Boolean(u.totpEnabledAt),
      requires2fa: requires2fa(u.role, settings['security.require2faRoles']),
      impersonatorId: s.impersonatorId,
      impersonationGrantId: s.impersonationGrantId,
    },
  };
}

/** Replace a session with a fresh token (rotation on 2FA, step-up, privilege change). */
async function rotate(db: Db, oldId: string, patch: { twoFactorPending?: boolean; stepUpAt?: Date | null }) {
  const old = await db.authSession.findFirst({ where: { id: oldId } });
  if (!old) return null;
  const token = newToken();
  await db.authSession.create({
    data: {
      id: sha256(token),
      userId: old.userId,
      expiresAt: old.expiresAt,
      absoluteExpiresAt: old.absoluteExpiresAt,
      twoFactorPending: patch.twoFactorPending ?? old.twoFactorPending,
      stepUpAt: patch.stepUpAt === undefined ? old.stepUpAt : patch.stepUpAt,
      impersonatorId: old.impersonatorId,
      impersonationGrantId: old.impersonationGrantId,
      ip: old.ip,
      userAgent: old.userAgent,
    },
  });
  await db.authSession.deleteMany({ where: { id: oldId } });
  return token;
}

async function consumeSecondFactor(db: Db, userId: string, code: string): Promise<boolean> {
  const user = await db.user.findFirstOrThrow({ where: { id: userId } });
  const clean = code.trim().toLowerCase();
  if (user.totpSecretEnc && /^\d{6}$/.test(clean)) {
    const step = verifyTotp(decryptField(user.totpSecretEnc), clean, user.totpLastStep);
    if (step == null) return false;
    await db.user.update({ where: { id: userId }, data: { totpLastStep: step } });
    return true;
  }
  // recovery code
  const codes = await db.recoveryCode.findMany({ where: { userId, usedAt: null }, take: 20 });
  for (const rc of codes) {
    if (await argonVerify(rc.codeHash, clean).catch(() => false)) {
      await db.recoveryCode.update({ where: { id: rc.id }, data: { usedAt: new Date() } });
      return true;
    }
  }
  return false;
}

/** Complete login with TOTP or a recovery code. Rotates the session token. */
export async function verifySecondFactor(academyId: string, sessionId: string, userId: string, code: string, meta: RequestMeta = {}) {
  if (await isLimited(academyId, 'loginAccount', `2fa:${userId}`)) return { ok: false as const, error: 'rateLimited' as const };
  return tenantTx(academyId, async (tx) => {
    if (!(await consumeSecondFactor(tx, userId, code))) {
      await recordFailure(academyId, 'loginAccount', `2fa:${userId}`);
      log.security('auth.2fa_failed', { academyId, userId, requestId: meta.requestId });
      return { ok: false as const, error: 'invalid' as const };
    }
    const token = await rotate(tx, sessionId, { twoFactorPending: false });
    return token ? { ok: true as const, token } : { ok: false as const, error: 'invalid' as const };
  });
}

/**
 * Begin (or resume) TOTP enrollment: returns the base32 secret to show as QR. Stored encrypted, not yet enabled.
 * Re-uses a pending secret so a page refresh after scanning doesn't invalidate the authenticator entry.
 */
export async function startTotpEnrollment(academyId: string, userId: string) {
  const u = await tenantDb(academyId).user.findFirstOrThrow({ where: { id: userId }, select: { totpSecretEnc: true, totpEnabledAt: true } });
  if (u.totpEnabledAt) throw new Error('already enrolled');
  if (u.totpSecretEnc) return decryptField(u.totpSecretEnc);
  const secret = generateTotpSecret();
  await tenantDb(academyId).user.update({ where: { id: userId }, data: { totpSecretEnc: encryptField(secret), totpEnabledAt: null, totpLastStep: null } });
  return secret;
}

/** Confirm enrollment with a first valid code → enable, issue recovery codes (shown once), rotate session. */
export async function confirmTotpEnrollment(academyId: string, sessionId: string, userId: string, code: string, meta: RequestMeta = {}) {
  return tenantTx(academyId, async (tx) => {
    const u = await tx.user.findFirstOrThrow({ where: { id: userId } });
    if (!u.totpSecretEnc) return { ok: false as const };
    const step = verifyTotp(decryptField(u.totpSecretEnc), code.trim(), null);
    if (step == null) return { ok: false as const };
    const codes = generateRecoveryCodes();
    await tx.recoveryCode.deleteMany({ where: { userId } });
    for (const c of codes) await tx.recoveryCode.create({ data: { userId, codeHash: await argonHash(c) } });
    await tx.user.update({ where: { id: userId }, data: { totpEnabledAt: new Date(), totpLastStep: step } });
    await audit(tx, { actor: { id: u.id, role: u.role }, module: 'users', action: '2fa.enabled', entityType: 'User', entityId: u.id, meta });
    await notifyCredentialChange(tx, u.id, '2fa');
    const token = await rotate(tx, sessionId, { twoFactorPending: false });
    return { ok: true as const, token, recoveryCodes: codes };
  });
}

/** Step-up re-authentication (docs/12 §2.6). Password + TOTP (if enrolled). Rotates the token. */
export async function stepUp(academyId: string, sessionId: string, userId: string, password: string, code: string | null, meta: RequestMeta = {}) {
  if (await isLimited(academyId, 'loginAccount', `stepup:${userId}`)) return { ok: false as const };
  return tenantTx(academyId, async (tx) => {
    const u = await tx.user.findFirstOrThrow({ where: { id: userId } });
    if (!(await verifyPassword(u.passwordHash, password))) {
      await recordFailure(academyId, 'loginAccount', `stepup:${userId}`);
      return { ok: false as const };
    }
    if (u.totpEnabledAt && !(code && (await consumeSecondFactor(tx, userId, code)))) return { ok: false as const };
    const token = await rotate(tx, sessionId, { stepUpAt: new Date() });
    await audit(tx, { actor: { id: u.id, role: u.role }, module: 'auth', action: 'stepup', entityType: 'User', entityId: u.id, meta });
    return token ? { ok: true as const, token } : { ok: false as const };
  });
}

export function hasFreshStepUp(stepUpAt: Date | null, maxAgeSec = 300): boolean {
  return Boolean(stepUpAt && Date.now() - stepUpAt.getTime() <= maxAgeSec * 1000);
}

export async function logout(academyId: string, token: string | undefined | null) {
  if (!token) return;
  await tenantDb(academyId).authSession.deleteMany({ where: { id: sha256(token) } });
}

/** Revoke all sessions of a user (privilege change, password change, "log out all devices"). */
export async function revokeUserSessions(db: Db, userId: string, exceptSessionId?: string) {
  await db.authSession.deleteMany({ where: { userId, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) } });
}

export async function listSessions(academyId: string, userId: string) {
  return tenantDb(academyId).authSession.findMany({
    where: { userId },
    orderBy: { lastSeenAt: 'desc' },
    take: 50,
    select: { id: true, createdAt: true, lastSeenAt: true, ip: true, userAgent: true },
  });
}

export async function newPasswordErrors(pw: string): Promise<string[]> {
  const errs = passwordPolicyErrors(pw);
  if (!errs.length && (await isBreachedPassword(pw))) errs.push('breached');
  return errs;
}

export async function changePassword(
  academyId: string,
  sessionId: string,
  userId: string,
  current: string,
  next: string,
  meta: RequestMeta = {},
): Promise<{ ok: true } | { ok: false; errors: string[] }> {
  const db = tenantDb(academyId);
  const user = await db.user.findFirstOrThrow({ where: { id: userId } });
  if (!(await verifyPassword(user.passwordHash, current))) return { ok: false, errors: ['currentWrong'] };
  const errs = await newPasswordErrors(next);
  if (next === current) errs.push('sameAsOld');
  if (errs.length) return { ok: false, errors: errs };
  const passwordHash = await hashPassword(next);
  await tenantTx(academyId, async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { passwordHash, mustChangePassword: false, passwordChangedAt: new Date() } });
    await revokeUserSessions(tx, userId, sessionId);
    await audit(tx, { actor: { id: user.id, role: user.role }, module: 'users', action: 'password.change', entityType: 'User', entityId: user.id, meta });
    await notifyCredentialChange(tx, user.id, 'password');
  });
  return { ok: true };
}

/** Reset token: single-use, hashed, 30-min expiry (docs/12 §2.7). Same response whether or not user exists. */
export async function requestPasswordReset(academyId: string, identifier: string, meta: RequestMeta = {}) {
  if ((await limit(academyId, 'resetIp', meta.ip ?? 'na')).limited) return null;
  const db = tenantDb(academyId);
  const user = await db.user.findFirst({ where: { academyId, ...normalizeIdentifier(identifier), deletedAt: null, isActive: true } });
  if (!user) return null;
  const token = newToken();
  await db.passwordResetToken.create({ data: { id: sha256(token), userId: user.id, expiresAt: new Date(Date.now() + 30 * 60_000) } });
  return { token, userId: user.id, email: user.email };
}

export async function resetPassword(academyId: string, token: string, next: string, meta: RequestMeta = {}): Promise<{ ok: true } | { ok: false; errors: string[] }> {
  const db = tenantDb(academyId);
  const row = await db.passwordResetToken.findFirst({ where: { id: sha256(token) }, include: { user: true } });
  if (!row || row.usedAt || row.expiresAt < new Date()) return { ok: false, errors: ['tokenInvalid'] };
  const errs = await newPasswordErrors(next);
  if (errs.length) return { ok: false, errors: errs };
  const passwordHash = await hashPassword(next);
  await tenantTx(academyId, async (tx) => {
    const used = await tx.passwordResetToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
    if (used.count !== 1) throw new Error('token already used');
    await tx.user.update({ where: { id: row.userId }, data: { passwordHash, mustChangePassword: false, failedLoginCount: 0, lockedUntil: null, passwordChangedAt: new Date() } });
    await revokeUserSessions(tx, row.userId);
    await audit(tx, { actor: { id: row.user.id, role: row.user.role }, module: 'users', action: 'password.reset', entityType: 'User', entityId: row.userId, meta });
    await notifyCredentialChange(tx, row.userId, 'password');
  });
  return { ok: true };
}

/** ASVS V2.2.3 / V2.5.x: tell the account owner (email + in-app) whenever a credential changes. No secrets in the message. */
export async function notifyCredentialChange(tx: Tx, userId: string, what: 'password' | '2fa' | '2faReset') {
  await notify(tx, { userId, type: `security.${what}Changed`, title: `security.${what}Changed`, channels: ['inApp', 'email'] });
}
