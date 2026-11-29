import { beforeAll, describe, expect, it } from 'vitest';
import { tenantDb } from '@/server/db/prisma';
import {
  changePassword,
  confirmTotpEnrollment,
  hasFreshStepUp,
  login,
  requestPasswordReset,
  resetPassword,
  resolveSession,
  startTotpEnrollment,
  stepUp,
  verifySecondFactor,
} from '@/server/services/auth';
import { totpNow } from '@/server/security/totp';
import { sha256 } from '@/server/auth/tokens';
import { createAcademy, createBranch, createUser, TEST_PASSWORD } from './helpers/factory';

const noDelay = { delay: async () => {} };
let A: { id: string };

beforeAll(async () => {
  A = await createAcademy();
  await createBranch(A.id);
});

describe('login (docs/12 §2.1)', () => {
  it('generic error for unknown user and wrong password', async () => {
    const u = await createUser(A.id, 'INSTRUCTOR');
    expect(await login(A.id, 'nobody@x.test', 'whatever123', { ip: '1.1.1.1' }, noDelay)).toEqual({ ok: false, error: 'invalid' });
    expect(await login(A.id, u.email!, 'wrongpass123', { ip: '1.1.1.1' }, noDelay)).toEqual({ ok: false, error: 'invalid' });
  });

  it('locks after 5 failures; lock is revealed only with a correct password; audited', async () => {
    const u = await createUser(A.id, 'RECEPTIONIST');
    for (let i = 0; i < 5; i++) await login(A.id, u.email!, 'wrongpass123', { ip: `2.2.2.${i}` }, noDelay);
    const wrong = await login(A.id, u.email!, 'wrongpass123', { ip: '2.2.2.9' }, noDelay);
    expect(wrong).toEqual({ ok: false, error: 'invalid' });
    const right = await login(A.id, u.email!, TEST_PASSWORD, { ip: '2.2.2.10' }, noDelay);
    expect(right.ok).toBe(false);
    if (!right.ok) expect(right.error).toBe('locked');
    expect(await tenantDb(A.id).auditLog.count({ where: { action: 'lockout', entityId: u.id } })).toBe(1);
  });

  it('inactive user gets the generic error', async () => {
    const u = await createUser(A.id, 'INSTRUCTOR');
    await tenantDb(A.id).user.update({ where: { id: u.id }, data: { isActive: false } });
    expect(await login(A.id, u.email!, TEST_PASSWORD, { ip: '3.3.3.3' }, noDelay)).toEqual({ ok: false, error: 'invalid' });
  });
});

describe('2FA (docs/12 §2.4)', () => {
  it('ADMIN must enroll; session stays 2FA-pending until enrollment; then TOTP required at next login', async () => {
    const u = await createUser(A.id, 'ADMIN');
    const r = await login(A.id, u.email!, TEST_PASSWORD, { ip: '4.4.4.4' }, noDelay);
    expect(r.ok && r.next).toBe('enrollTotp');
    if (!r.ok) return;
    const s = (await resolveSession(A.id, r.token))!;
    expect(s.twoFactorPending).toBe(true);

    const secret = await startTotpEnrollment(A.id, u.id);
    expect(await startTotpEnrollment(A.id, u.id)).toBe(secret); // refresh-safe
    const enrolled = await confirmTotpEnrollment(A.id, s.sessionId, u.id, totpNow(secret));
    expect(enrolled.ok).toBe(true);
    if (!enrolled.ok) return;
    expect(enrolled.recoveryCodes).toHaveLength(10);
    expect(await resolveSession(A.id, r.token)).toBeNull(); // rotated
    const s2 = (await resolveSession(A.id, enrolled.token!))!;
    expect(s2.twoFactorPending).toBe(false);

    const r2 = await login(A.id, u.email!, TEST_PASSWORD, { ip: '4.4.4.5' }, noDelay);
    expect(r2.ok && r2.next).toBe('totp');
    if (!r2.ok) return;
    const s3 = (await resolveSession(A.id, r2.token))!;
    expect((await verifySecondFactor(A.id, s3.sessionId, u.id, '000000')).ok).toBe(false);
    // recovery code works once
    const v = await verifySecondFactor(A.id, s3.sessionId, u.id, enrolled.recoveryCodes![0]);
    expect(v.ok).toBe(true);
    const r3 = await login(A.id, u.email!, TEST_PASSWORD, { ip: '4.4.4.6' }, noDelay);
    if (!r3.ok) throw new Error('login');
    const s4 = (await resolveSession(A.id, r3.token))!;
    expect((await verifySecondFactor(A.id, s4.sessionId, u.id, enrolled.recoveryCodes![0])).ok).toBe(false);
  });

  it('TOTP secret is stored encrypted', async () => {
    const u = await createUser(A.id, 'MANAGER');
    const secret = await startTotpEnrollment(A.id, u.id);
    const row = await tenantDb(A.id).user.findFirstOrThrow({ where: { id: u.id } });
    expect(row.totpSecretEnc).toMatch(/^v1\./);
    expect(row.totpSecretEnc).not.toContain(secret);
  });
});

describe('sessions (docs/12 §2.5–2.7)', () => {
  it('idle timeout expires the session', async () => {
    const u = await createUser(A.id, 'STUDENT');
    const r = await login(A.id, u.email!, TEST_PASSWORD, { ip: '5.5.5.5' }, noDelay);
    if (!r.ok) throw new Error('login');
    await tenantDb(A.id).authSession.update({ where: { id: sha256(r.token) }, data: { lastSeenAt: new Date(Date.now() - 31 * 60_000) } });
    expect(await resolveSession(A.id, r.token)).toBeNull();
  });

  it('step-up requires the password and rotates the token', async () => {
    const u = await createUser(A.id, 'INSTRUCTOR');
    const r = await login(A.id, u.email!, TEST_PASSWORD, { ip: '5.5.5.6' }, noDelay);
    if (!r.ok) throw new Error('login');
    const s = (await resolveSession(A.id, r.token))!;
    expect(hasFreshStepUp(s.stepUpAt)).toBe(false);
    expect((await stepUp(A.id, s.sessionId, u.id, 'nope-wrong-1', null)).ok).toBe(false);
    const ok = await stepUp(A.id, s.sessionId, u.id, TEST_PASSWORD, null);
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    const s2 = (await resolveSession(A.id, ok.token!))!;
    expect(hasFreshStepUp(s2.stepUpAt)).toBe(true);
  });

  it('password change revokes other sessions; rejects breached passwords', async () => {
    const u = await createUser(A.id, 'INSTRUCTOR');
    const r1 = await login(A.id, u.email!, TEST_PASSWORD, { ip: '6.6.6.1' }, noDelay);
    const r2 = await login(A.id, u.email!, TEST_PASSWORD, { ip: '6.6.6.2' }, noDelay);
    if (!r1.ok || !r2.ok) throw new Error('login');
    const s1 = (await resolveSession(A.id, r1.token))!;
    expect(await changePassword(A.id, s1.sessionId, u.id, TEST_PASSWORD, 'monkey12345')).toEqual({ ok: false, errors: ['breached'] });
    expect((await changePassword(A.id, s1.sessionId, u.id, TEST_PASSWORD, 'Fresh-Garden-42x')).ok).toBe(true);
    expect(await resolveSession(A.id, r1.token)).not.toBeNull();
    expect(await resolveSession(A.id, r2.token)).toBeNull();
  });

  it('reset token: 30-min expiry, single use, revokes all sessions', async () => {
    const u = await createUser(A.id, 'STUDENT');
    const r = await login(A.id, u.email!, TEST_PASSWORD, { ip: '7.7.7.1' }, noDelay);
    if (!r.ok) throw new Error('login');
    const t = (await requestPasswordReset(A.id, u.email!, { ip: '7.7.7.2' }))!;
    const row = await tenantDb(A.id).passwordResetToken.findFirstOrThrow({ where: { id: sha256(t.token) } });
    expect(row.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(30 * 60_000 + 1000);
    expect((await resetPassword(A.id, t.token, 'Brand-New-Pass-77')).ok).toBe(true);
    expect((await resetPassword(A.id, t.token, 'Another-Pass-88')).ok).toBe(false);
    expect(await resolveSession(A.id, r.token)).toBeNull();
    expect(await requestPasswordReset(A.id, 'unknown@x.test', { ip: '7.7.7.3' })).toBeNull();
  });
});

describe('rate limiting (docs/12 §5)', () => {
  it('successful logins do not consume the per-account failure budget', async () => {
    const u = await createUser(A.id, 'INSTRUCTOR');
    for (let i = 0; i < 12; i++) {
      const r = await login(A.id, u.email!, TEST_PASSWORD, { ip: `9.9.9.${i}` }, noDelay);
      expect(r.ok).toBe(true);
    }
  });
  it('10 failed attempts on one account are rate-limited even from many IPs', async () => {
    const u = await createUser(A.id, 'STUDENT');
    // reset lockout between attempts so we hit the rate limiter, not the lock
    for (let i = 0; i < 10; i++) {
      await login(A.id, u.email!, 'wrong-pass-' + i, { ip: `8.8.${i}.1` }, noDelay);
      await tenantDb(A.id).user.update({ where: { id: u.id }, data: { failedLoginCount: 0, lockedUntil: null } });
    }
    expect(await login(A.id, u.email!, TEST_PASSWORD, { ip: '8.8.99.1' }, noDelay)).toEqual({ ok: false, error: 'rateLimited' });
  });
});
