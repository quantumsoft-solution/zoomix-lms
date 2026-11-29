import { beforeAll, describe, expect, it } from 'vitest';
import { tenantDb } from '@/server/db/prisma';
import { confirmEmail, confirmUserPhone, sendEmailVerification, sendPhoneOtp, verifyPhoneOtp } from '@/server/services/verification';
import { createAcademy, createBranch, createUser } from '../helpers/factory';

let A: string, B: string;
beforeAll(async () => {
  A = (await createAcademy()).id;
  B = (await createAcademy()).id;
  await createBranch(A);
  await createBranch(B);
});

describe('phone OTP (docs/12 §2.2)', () => {
  it('6 digits, stored hashed, single use, max 5 attempts', async () => {
    let code = '';
    await sendPhoneOtp(A, '01011112222', 'verify_phone', { ip: '5.5.5.5' }, { deliver: async (c) => void (code = c) });
    expect(code).toMatch(/^\d{6}$/);
    const ch = await tenantDb(A).otpChallenge.findFirstOrThrow({ where: { phone: '01011112222' } });
    expect(ch.codeHmac).not.toContain(code);
    expect(await verifyPhoneOtp(B, '01011112222', 'verify_phone', code)).toBe(false); // other tenant
    expect(await verifyPhoneOtp(A, '01011112222', 'verify_phone', code)).toBe(true);
    expect(await verifyPhoneOtp(A, '01011112222', 'verify_phone', code)).toBe(false); // single use

    await sendPhoneOtp(A, '01011113333', 'verify_phone', { ip: '5.5.5.6' }, { deliver: async (c) => void (code = c) });
    for (let i = 0; i < 5; i++) expect(await verifyPhoneOtp(A, '01011113333', 'verify_phone', '000000' === code ? '111111' : '000000')).toBe(false);
    expect(await verifyPhoneOtp(A, '01011113333', 'verify_phone', code)).toBe(false); // locked after 5 attempts
  });

  it('expires after 5 minutes', async () => {
    let code = '';
    await sendPhoneOtp(A, '01011114444', 'verify_phone', { ip: '5.5.5.7' }, { deliver: async (c) => void (code = c) });
    await tenantDb(A).otpChallenge.updateMany({ where: { phone: '01011114444' }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await verifyPhoneOtp(A, '01011114444', 'verify_phone', code)).toBe(false);
  });

  it('rate limit: 3 sends per phone per 15 minutes', async () => {
    const d = { deliver: async () => {} };
    for (let i = 0; i < 3; i++) await sendPhoneOtp(A, '01011115555', 'verify_phone', { ip: `5.5.6.${i}` }, d);
    await expect(sendPhoneOtp(A, '01011115555', 'verify_phone', { ip: '5.5.6.9' }, d)).rejects.toThrow('rateLimited');
  });

  it('confirmUserPhone marks the phone verified', async () => {
    const u = await createUser(A, 'STUDENT', { phone: '01011116666' });
    let code = '';
    await sendPhoneOtp(A, '01011116666', 'verify_phone', { ip: '5.5.7.1' }, { deliver: async (c) => void (code = c) });
    expect(await confirmUserPhone(A, u.id, code)).toBe(true);
    expect((await tenantDb(A).user.findFirstOrThrow({ where: { id: u.id } })).phoneVerifiedAt).not.toBeNull();
  });
});

describe('email verification (docs/12 §2.3)', () => {
  it('single-use token, bound to the email, tenant-scoped', async () => {
    const u = await createUser(A, 'INSTRUCTOR');
    const token = await sendEmailVerification(A, u.id, 'http://t', 'ar');
    expect(await confirmEmail(B, token)).toBe(false);
    expect(await confirmEmail(A, token)).toBe(true);
    expect(await confirmEmail(A, token)).toBe(false);
    const t2 = await sendEmailVerification(A, u.id, 'http://t', 'ar');
    await tenantDb(A).user.update({ where: { id: u.id }, data: { email: `changed-${u.id}@x.test` } });
    expect(await confirmEmail(A, t2)).toBe(false); // email changed → invalid
  });
});
