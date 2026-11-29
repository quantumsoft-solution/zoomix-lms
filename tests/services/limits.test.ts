import { describe, expect, it } from 'vitest';
import { rootPrisma } from '@/server/db/prisma';
import { RATE, limit } from '@/server/security/rate-limit';
import { requestPasswordReset } from '@/server/services/auth';
import { submitPublicRequest } from '@/server/services/registration';
import { startReportExport } from '@/server/services/reports';
import { startTenantExport } from '@/server/platform/tenant-data';
import { createAcademy, createBranch, createUser } from '../helpers/factory';
import { ctxFor, rejectsWith } from '../helpers/ctx';

/** Phase 5: every abuse-prone endpoint is rate-limited, per tenant (docs/12 §5, docs/15). */
describe('rate limits (Phase 5 verification)', () => {
  it('every rule has a sane budget', () => {
    for (const [k, r] of Object.entries(RATE)) {
      expect(r.max, k).toBeGreaterThan(0);
      expect(r.windowMs, k).toBeGreaterThanOrEqual(60_000);
    }
  });

  it('password reset: 5 per IP per hour, then silently ignored', async () => {
    const A = (await createAcademy()).id;
    for (let i = 0; i < 5; i++) await requestPasswordReset(A, 'nobody@test.local', { ip: '9.9.1.1' });
    const before = await rootPrisma.rateLimitHit.count({ where: { key: `${A}:resetIp:9.9.1.1` } });
    expect(before).toBe(5);
    expect(await requestPasswordReset(A, 'nobody@test.local', { ip: '9.9.1.1' })).toBeNull();
    expect(await rootPrisma.rateLimitHit.count({ where: { key: `${A}:resetIp:9.9.1.1` } })).toBe(5);
  });

  it('public registration form: 6th submission from one IP → rateLimited', async () => {
    const A = (await createAcademy()).id;
    for (let i = 0; i < 5; i++) await limit(A, 'publicForm', '9.9.2.2');
    const r = await submitPublicRequest(A, { nameAr: 'طالب', nameEn: 'S', phone: '01012345678', programId: 'x', preferredBranchId: 'y', consent: true }, { ip: '9.9.2.2' });
    expect(r).toMatchObject({ ok: false });
  });

  it('limits are per academy: exhausting A does not throttle B', async () => {
    const A = (await createAcademy()).id;
    const B = (await createAcademy()).id;
    for (let i = 0; i < RATE.verifyPage.max; i++) await limit(A, 'verifyPage', '9.9.3.3');
    expect((await limit(A, 'verifyPage', '9.9.3.3')).limited).toBe(true);
    expect((await limit(B, 'verifyPage', '9.9.3.3')).limited).toBe(false);
  });

  it('report and academy exports: 20 per user per hour', async () => {
    const A = (await createAcademy()).id;
    await createBranch(A, 'NC');
    const admin = (await createUser(A, 'ADMIN')).id;
    for (let i = 0; i < RATE.export.max; i++) await limit(A, 'export', admin);
    await rejectsWith(startReportExport(await ctxFor(A, admin), 'revenue', {}), 'DomainError', 'rateLimited');
    for (let i = 0; i < RATE.export.max; i++) await limit(A, 'export', `tenant:${admin}`);
    await rejectsWith(startTenantExport(A, admin), 'DomainError', 'rateLimited');
  });
});
