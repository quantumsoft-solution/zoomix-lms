import net from 'node:net';
import { beforeAll, describe, expect, it } from 'vitest';
import { clamdScan } from '@/server/storage/clamav';
import { rootPrisma, tenantDb } from '@/server/db/prisma';
import { ALERT_RULES, securitySignal } from '@/server/security/alerts';
import { assertWritable, cancelWindow, invalidateMaintenanceCache, relevantWindows, scheduleWindow } from '@/server/platform/maintenance';
import { createAcademy, createBranch, createUser } from '../helpers/factory';
import { rejectsWith } from '../helpers/ctx';

let A: string, B: string, adminA: string, op: { id: string };
const H = 3600_000;

beforeAll(async () => {
  A = (await createAcademy()).id;
  B = (await createAcademy()).id;
  await createBranch(A, 'NC');
  adminA = (await createUser(A, 'ADMIN')).id;
  op = await rootPrisma.platformUser.create({ data: { email: `mw-${Date.now()}@q.dev`, passwordHash: 'x', nameAr: 'م', nameEn: 'Op' } });
});

describe('security alert rules (docs/12 §6)', () => {
  it('fires exactly once when a window reaches the threshold and notifies the academy admins', async () => {
    const subject = `tenant-${Date.now()}`;
    const { threshold } = ALERT_RULES.failedLogins;
    for (let i = 1; i < threshold; i++) await securitySignal('failedLogins', A, subject);
    expect(await tenantDb(A).notification.count({ where: { userId: adminA, type: 'security.alert' } })).toBe(0);
    expect(await securitySignal('failedLogins', A, subject)).toBe(threshold);
    expect(await securitySignal('failedLogins', A, subject)).toBe(threshold + 1);
    expect(await tenantDb(A).notification.count({ where: { userId: adminA, type: 'security.alert' } })).toBe(1);
  });

  it('counters are per academy (B is not affected by A)', async () => {
    expect(await securitySignal('permissionDenials', B, 'u1')).toBe(1);
  });
});

describe('maintenance windows (docs/14 §8)', () => {
  it('rejects invalid windows (end before start, longer than 24 h, already over)', async () => {
    const now = Date.now();
    await rejectsWith(scheduleWindow(op, { academyId: A, startsAt: new Date(now + 2 * H), endsAt: new Date(now + H), messageAr: 'ص', messageEn: 'm', readOnly: true }), 'DomainError', 'validation');
    await rejectsWith(scheduleWindow(op, { academyId: A, startsAt: new Date(now), endsAt: new Date(now + 25 * H), messageAr: 'ص', messageEn: 'm', readOnly: true }), 'DomainError', 'validation');
    await rejectsWith(scheduleWindow(op, { academyId: A, startsAt: new Date(now - 3 * H), endsAt: new Date(now - H), messageAr: 'ص', messageEn: 'm', readOnly: true }), 'DomainError', 'validation');
  });

  it('banner from 48 h before; read-only freezes writes for that academy only; audited; cancel restores', async () => {
    const now = Date.now();
    const soon = await scheduleWindow(op, { academyId: A, startsAt: new Date(now + 30 * H), endsAt: new Date(now + 31 * H), messageAr: 'ص', messageEn: 'm', readOnly: true });
    expect((await relevantWindows(A)).map((w) => w.id)).toContain(soon.id);
    await assertWritable(A); // upcoming ≠ active
    const live = await scheduleWindow(op, { academyId: A, startsAt: new Date(now - 60_000), endsAt: new Date(now + H), messageAr: 'ص', messageEn: 'm', readOnly: true });
    await rejectsWith(assertWritable(A), 'DomainError', 'maintenance');
    await assertWritable(B); // other academy untouched
    expect(await rootPrisma.platformAuditLog.count({ where: { entityId: live.id, action: 'maintenance.schedule' } })).toBe(1);
    await cancelWindow(op, live.id);
    await cancelWindow(op, soon.id);
    invalidateMaintenanceCache();
    await assertWritable(A);
  });
});

describe('ClamAV adapter (ASVS V12.4.2)', () => {
  const fake = (reply: string | null) =>
    new Promise<{ port: number; close: () => void; got: () => Buffer }>((resolve) => {
      let buf = Buffer.alloc(0);
      const srv = net.createServer((s) => {
        s.on('data', (d) => {
          buf = Buffer.concat([buf, d]);
          // end of stream = trailing zero-length chunk
          if (reply !== null && buf.subarray(-4).equals(Buffer.alloc(4))) s.end(`${reply}\0`);
        });
      });
      srv.listen(0, '127.0.0.1', () => resolve({ port: (srv.address() as { port: number }).port, close: () => srv.close(), got: () => buf }));
    });

  it('clean / infected / unavailable (fail closed)', async () => {
    const ok = await fake('stream: OK');
    expect(await clamdScan(Buffer.from('hello'), { host: '127.0.0.1', port: ok.port })).toBe('clean');
    expect(ok.got().subarray(0, 10).toString()).toBe('zINSTREAM\0');
    ok.close();
    const bad = await fake('stream: Eicar-Test-Signature FOUND');
    expect(await clamdScan(Buffer.from('X5O!P%@AP'), { host: '127.0.0.1', port: bad.port })).toBe('infected');
    bad.close();
    const hang = await fake(null);
    await expect(clamdScan(Buffer.from('x'), { host: '127.0.0.1', port: hang.port, timeoutMs: 200 })).rejects.toThrow();
    hang.close();
  });
});

describe('activation-link handover (D64)', () => {
  it('reception gets a single-use link for its own students only; works once; not for activated accounts', async () => {
    const { issueHandoverLink } = await import('@/server/services/users');
    const { resetPassword } = await import('@/server/services/auth');
    const { ctxFor } = await import('../helpers/ctx');
    const C = (await createAcademy()).id;
    const nc = (await createBranch(C, 'NC')).id;
    const he = (await createBranch(C, 'HE')).id;
    const rec = (await createUser(C, 'RECEPTIONIST', { branchId: nc })).id;
    const mine = (await createUser(C, 'STUDENT', { branchId: nc })).id;
    const other = (await createUser(C, 'STUDENT', { branchId: he })).id;
    const instr = (await createUser(C, 'INSTRUCTOR')).id;
    const ctx = await ctxFor(C, rec);
    const a = await issueHandoverLink(ctx, mine, { appUrl: 'https://x.test', locale: 'ar' });
    const b = await issueHandoverLink(ctx, mine, { appUrl: 'https://x.test', locale: 'ar' });
    expect(b.link).toMatch(/^https:\/\/x\.test\/ar\/reset-password\?token=/);
    const tok = (l: string) => new URL(l).searchParams.get('token')!;
    expect(await resetPassword(C, tok(a.link), 'NewPassw0rd-2026')).toEqual({ ok: false, errors: ['tokenInvalid'] }); // superseded
    expect(await resetPassword(C, tok(b.link), 'NewPassw0rd-2026')).toEqual({ ok: true });
    expect(await resetPassword(C, tok(b.link), 'NewPassw0rd-2027')).toEqual({ ok: false, errors: ['tokenInvalid'] }); // single use
    await rejectsWith(issueHandoverLink(ctx, other, { appUrl: 'https://x.test', locale: 'ar' }), 'NotFoundError'); // other branch
    await rejectsWith(issueHandoverLink(ctx, instr, { appUrl: 'https://x.test', locale: 'ar' }), 'NotFoundError'); // out of scope
    await tenantDb(C).user.update({ where: { id: mine }, data: { lastLoginAt: new Date() } });
    await rejectsWith(issueHandoverLink(ctx, mine, { appUrl: 'https://x.test', locale: 'ar' }), 'DomainError', 'alreadyActivated');
    expect(await tenantDb(C).auditLog.count({ where: { action: 'user.handover_link', entityId: mine } })).toBe(2);
  });
});
