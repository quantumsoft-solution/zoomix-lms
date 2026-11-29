/**
 * M13 Certificates. OWNS: Certificate, CertificateSequence.
 * Eligibility (nightly job + on demand) → Head nominates → Manager approves (system issues number + verification
 * code) or rejects → Receptionist prints & hands over → Admin may revoke (step-up + reason). Public verify shows
 * only name, program, level, issue date, status.
 */
import { randomBytes } from 'node:crypto';
import type { UserCtx } from '../ctx';
import type { Tx } from '../db/prisma';
import { tenantTx } from '../db/prisma';
import { assertCan, ForbiddenError, NotFoundError } from '../auth/permissions';
import { scopeWhere } from '../auth/scope';
import { audit } from '../audit/audit';
import { DomainError } from '../core/errors';
import { assertTransition, CERTIFICATE } from '../state/machines';
import { getSettings } from '../settings';
import { notify } from './notifications';
import { attendanceRate } from './attendance';
import { weightedTotal, type SchemeComponent } from './grades';
import { handlers } from '../jobs/handlers';

export const OWNS = ['certificate', 'certificateSequence'] as const;

export interface EligibilityInput {
  enrollmentStatus: string;
  attendancePercent: number | null;
  finalGradePercent: number | null;
  finalProject: { approved: boolean; passed: boolean } | null;
  hasFinalProjectComponent: boolean;
  minAttendance: number;
  minGrade: number;
  requireNoDues: boolean;
  outstandingDues: number;
}
export type IneligibleReason = 'enrollment' | 'attendance' | 'grade' | 'finalProject' | 'dues';

/** Pure eligibility rule (M13). */
export function evaluateEligibility(i: EligibilityInput): { eligible: boolean; reasons: IneligibleReason[] } {
  const reasons: IneligibleReason[] = [];
  if (!['ACTIVE', 'COMPLETED'].includes(i.enrollmentStatus)) reasons.push('enrollment');
  if (i.attendancePercent === null || i.attendancePercent < i.minAttendance) reasons.push('attendance');
  if (i.finalGradePercent === null || i.finalGradePercent < i.minGrade) reasons.push('grade');
  if (i.hasFinalProjectComponent && !(i.finalProject?.approved && i.finalProject.passed)) reasons.push('finalProject');
  if (i.requireNoDues && i.outstandingDues > 0) reasons.push('dues');
  return { eligible: reasons.length === 0, reasons };
}

/** Compute eligibility for a batch of enrollments (bounded), inside a tenant tx. */
async function eligibilityFor(tx: Tx, academyId: string, enrollmentIds: string[]) {
  const settings = await getSettings(tx as never, academyId);
  const rows = await tx.enrollment.findMany({
    where: { id: { in: enrollmentIds } },
    include: {
      group: { include: { level: true } },
      attendance: { select: { status: true } },
      feePlan: { include: { installments: { select: { amount: true, paidAmount: true } } } },
    },
    take: 1000,
  });
  const [entries, fps] = await Promise.all([
    tx.gradeEntry.findMany({ where: { status: 'APPROVED', OR: rows.map((r) => ({ groupId: r.groupId, studentId: r.studentId })) }, select: { groupId: true, studentId: true, componentKey: true, scorePercent: true }, take: 50000 }),
    tx.finalProjectSubmission.findMany({ where: { OR: rows.map((r) => ({ groupId: r.groupId, studentId: r.studentId })) }, include: { evaluations: { orderBy: { submittedAt: 'desc' }, take: 1 } }, take: 5000 }),
  ]);
  return rows.map((r) => {
    const scheme = r.group.gradeSchemeSnapshot as unknown as SchemeComponent[];
    const byComp: Record<string, number[]> = {};
    for (const e of entries) if (e.groupId === r.groupId && e.studentId === r.studentId) (byComp[e.componentKey] ??= []).push(e.scorePercent);
    const rate = attendanceRate(r.attendance, settings['attendance.excusedCountsAsPresent']);
    const attKey = scheme.find((c) => c.type === 'ATTENDANCE')?.key;
    if (attKey && rate !== null) byComp[attKey] = [rate * 100];
    const total = weightedTotal(scheme, byComp).total;
    const fp = fps.find((f) => f.groupId === r.groupId && f.studentId === r.studentId);
    const dues = r.feePlan ? r.feePlan.installments.reduce((s, i) => s + Math.max(0, i.amount - i.paidAmount), 0) : 0;
    const attendancePercent = rate === null ? null : Math.round(rate * 10000) / 100;
    const res = evaluateEligibility({
      enrollmentStatus: r.status,
      attendancePercent,
      finalGradePercent: total,
      finalProject: fp ? { approved: fp.status === 'APPROVED', passed: Boolean(fp.evaluations[0]?.passed) } : null,
      hasFinalProjectComponent: scheme.some((c) => c.type === 'FINAL_PROJECT'),
      minAttendance: r.group.level.minAttendancePercent,
      minGrade: r.group.level.minFinalGradePercent,
      requireNoDues: settings['certificate.requireNoDues'],
      outstandingDues: dues,
    });
    return { enrollmentId: r.id, ...res, attendancePercent, finalGradePercent: total };
  });
}

/**
 * Refresh ELIGIBLE rows for running/completed groups: create missing ELIGIBLE certificates, drop ELIGIBLE rows that
 * no longer qualify. Never touches certificates already in the flow. Idempotent.
 */
export async function refreshEligibilityTx(tx: Tx, academyId: string, groupId?: string) {
  const candidates = await tx.enrollment.findMany({
    where: { status: { in: ['ACTIVE', 'COMPLETED'] }, group: { status: { in: ['RUNNING', 'COMPLETED'] }, ...(groupId ? { id: groupId } : {}) }, OR: [{ certificate: null }, { certificate: { status: 'ELIGIBLE' } }] },
    select: { id: true },
    take: 5000,
  });
  let created = 0;
  let removed = 0;
  for (let i = 0; i < candidates.length; i += 200) {
    const batch = await eligibilityFor(tx, academyId, candidates.slice(i, i + 200).map((c) => c.id));
    for (const b of batch) {
      const cur = await tx.certificate.findFirst({ where: { enrollmentId: b.enrollmentId } });
      if (b.eligible && !cur) {
        await tx.certificate.create({ data: { enrollmentId: b.enrollmentId, status: 'ELIGIBLE', attendancePercent: b.attendancePercent, finalGradePercent: b.finalGradePercent } });
        created++;
      } else if (b.eligible && cur) {
        await tx.certificate.update({ where: { id: cur.id }, data: { attendancePercent: b.attendancePercent, finalGradePercent: b.finalGradePercent } });
      } else if (!b.eligible && cur?.status === 'ELIGIBLE') {
        await tx.certificate.delete({ where: { id: cur.id } });
        removed++;
      }
    }
  }
  return { checked: candidates.length, created, removed };
}

handlers['certificates.eligibility'] = async ({ academyId }) => {
  await tenantTx(academyId, (tx) => refreshEligibilityTx(tx, academyId), { timeout: 120_000 });
};

export async function refreshEligibility(ctx: UserCtx, groupId?: string) {
  assertCan(ctx.user, 'certificates', 'nominate');
  if (groupId && !(await ctx.db.group.findFirst({ where: { AND: [scopeWhere(ctx.user, 'certificates', 'group'), { id: groupId }] } }))) throw new NotFoundError();
  return ctx.tx((tx) => refreshEligibilityTx(tx, ctx.academyId, groupId), { timeout: 60_000 });
}

/** Why a student is NOT eligible (for the Head's list). */
export async function eligibilityReport(ctx: UserCtx, groupId: string) {
  assertCan(ctx.user, 'certificates', 'view');
  const g = await ctx.db.group.findFirst({ where: { AND: [scopeWhere(ctx.user, 'certificates', 'group'), { id: groupId }] } });
  if (!g) throw new NotFoundError();
  const enr = await ctx.db.enrollment.findMany({ where: { groupId, status: { in: ['ACTIVE', 'COMPLETED'] } }, select: { id: true }, take: 500 });
  return ctx.tx((tx) => eligibilityFor(tx, ctx.academyId, enr.map((e) => e.id)));
}

const include = {
  enrollment: { include: { student: { select: { id: true, nameAr: true, nameEn: true, studentCode: true, userId: true, homeBranchId: true } }, group: { select: { id: true, code: true, branchId: true, level: { select: { nameAr: true, nameEn: true, program: { select: { nameAr: true, nameEn: true } } } } } } } },
} as const;

export async function listCertificates(ctx: UserCtx, f: { status?: string[]; groupId?: string; q?: string } = {}) {
  assertCan(ctx.user, 'certificates', 'view');
  return ctx.db.certificate.findMany({
    where: {
      AND: [
        scopeWhere(ctx.user, 'certificates', 'certificate'),
        f.status?.length ? { status: { in: f.status as never } } : {},
        f.groupId ? { enrollment: { groupId: f.groupId } } : {},
        f.q ? { OR: [{ number: { contains: f.q } }, { enrollment: { student: { OR: [{ nameAr: { contains: f.q } }, { nameEn: { contains: f.q, mode: 'insensitive' } }, { studentCode: { contains: f.q } }] } } }] } : {},
      ],
    },
    include,
    orderBy: [{ updatedAt: 'desc' }],
    take: 300,
  });
}

export async function getCertificate(ctx: UserCtx, id: string) {
  assertCan(ctx.user, 'certificates', 'view');
  const c = await ctx.db.certificate.findFirst({ where: { AND: [scopeWhere(ctx.user, 'certificates', 'certificate'), { id }] }, include });
  if (!c) throw new NotFoundError();
  return c;
}

/** Head nominates eligible students (bulk). */
export async function nominate(ctx: UserCtx, ids: string[]) {
  assertCan(ctx.user, 'certificates', 'nominate');
  return ctx.tx(async (tx) => {
    const rows = await tx.certificate.findMany({ where: { AND: [scopeWhere(ctx.user, 'certificates', 'certificate'), { id: { in: ids } }] }, take: 500 });
    if (rows.length !== ids.length) throw new NotFoundError();
    for (const c of rows) {
      assertTransition(CERTIFICATE, c.status, 'NOMINATED');
      await tx.certificate.update({ where: { id: c.id }, data: { status: 'NOMINATED', nominatedById: ctx.user.id, nominatedAt: new Date() } });
    }
    await audit(tx, { actor: ctx.user, module: 'certificates', action: 'certificate.nominate', entityType: 'Certificate', entityId: ids.join(',').slice(0, 190), after: { count: rows.length }, meta: ctx.meta });
    const managers = await tx.user.findMany({ where: { role: 'MANAGER', isActive: true }, select: { id: true }, take: 20 });
    for (const m of managers) await notify(tx, { userId: m.id, type: 'certificate.nominated', title: String(rows.length) });
    return { nominated: rows.length };
  });
}

async function nextCertificateNumber(tx: Tx, academyId: string, year: number) {
  await tx.$executeRaw`INSERT INTO "CertificateSequence" ("academyId", "year", "last") VALUES (${academyId}, ${year}, 0) ON CONFLICT DO NOTHING`;
  const rows = await tx.$queryRaw<{ last: number }[]>`SELECT "last" FROM "CertificateSequence" WHERE "academyId" = ${academyId} AND "year" = ${year} FOR UPDATE`;
  const next = Number(rows[0].last) + 1;
  await tx.$executeRaw`UPDATE "CertificateSequence" SET "last" = ${next} WHERE "academyId" = ${academyId} AND "year" = ${year}`;
  return `CERT-${year}-${String(next).padStart(6, '0')}`;
}

/** Unambiguous verification code (no 0/O/1/I), 10 chars ≈ 50 bits. */
export function newVerificationCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(10);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

/** Manager decision. Approval issues the certificate immediately (number + code). */
export async function decideCertificate(ctx: UserCtx, input: { id: string; approve: boolean; reason?: string }) {
  assertCan(ctx.user, 'certificates', input.approve ? 'approve' : 'reject');
  if (!input.approve && !input.reason?.trim()) throw new DomainError('reasonRequired');
  return ctx.tx(async (tx) => {
    const c = await tx.certificate.findFirst({ where: { AND: [scopeWhere(ctx.user, 'certificates', 'certificate'), { id: input.id }] }, include });
    if (!c) throw new NotFoundError();
    if (c.nominatedById === ctx.user.id) throw new DomainError('selfApproval', {}, 403);
    if (!input.approve) {
      assertTransition(CERTIFICATE, c.status, 'REJECTED');
      await tx.certificate.update({ where: { id: c.id }, data: { status: 'REJECTED', rejectReason: input.reason, approvedById: ctx.user.id, approvedAt: new Date() } });
      await audit(tx, { actor: ctx.user, module: 'certificates', action: 'certificate.reject', entityType: 'Certificate', entityId: c.id, before: { status: c.status }, after: { status: 'REJECTED' }, reason: input.reason, meta: ctx.meta });
      if (c.nominatedById) await notify(tx, { userId: c.nominatedById, type: 'certificate.rejected', title: c.enrollment.student.nameAr });
      return { status: 'REJECTED' as const };
    }
    assertTransition(CERTIFICATE, c.status, 'APPROVED');
    const now = new Date();
    const number = await nextCertificateNumber(tx, ctx.academyId, now.getUTCFullYear());
    const code = newVerificationCode();
    await tx.certificate.update({ where: { id: c.id }, data: { status: 'ISSUED', approvedById: ctx.user.id, approvedAt: now, issuedAt: now, number, verificationCode: code } });
    await audit(tx, { actor: ctx.user, module: 'certificates', action: 'certificate.issue', entityType: 'Certificate', entityId: c.id, before: { status: c.status }, after: { status: 'ISSUED', number }, meta: ctx.meta });
    await notify(tx, { userId: c.enrollment.student.userId, type: 'certificate.issued', title: number });
    const recs = await tx.user.findMany({ where: { role: 'RECEPTIONIST', isActive: true, branchId: { in: [c.enrollment.student.homeBranchId, c.enrollment.group.branchId] } }, select: { id: true }, take: 20 });
    for (const r of recs) await notify(tx, { userId: r.id, type: 'certificate.readyToPrint', title: number });
    return { status: 'ISSUED' as const, number };
  });
}

export async function handOver(ctx: UserCtx, input: { id: string; toName: string }) {
  assertCan(ctx.user, 'certificates', 'update');
  return ctx.tx(async (tx) => {
    const c = await tx.certificate.findFirst({ where: { AND: [scopeWhere(ctx.user, 'certificates', 'certificate'), { id: input.id }] } });
    if (!c) throw new NotFoundError();
    assertTransition(CERTIFICATE, c.status, 'HANDED_OVER');
    await tx.certificate.update({ where: { id: c.id }, data: { status: 'HANDED_OVER', handedOverAt: new Date(), handedOverById: ctx.user.id, handedOverToName: input.toName } });
    await audit(tx, { actor: ctx.user, module: 'certificates', action: 'certificate.handover', entityType: 'Certificate', entityId: c.id, after: { toName: input.toName }, meta: ctx.meta });
  });
}

/** Admin only: revoke (step-up enforced by the action). */
export async function revokeCertificate(ctx: UserCtx, input: { id: string; reason: string }) {
  assertCan(ctx.user, 'certificates', 'update');
  if (ctx.user.role !== 'ADMIN') throw new ForbiddenError();
  if (input.reason.trim().length < 3) throw new DomainError('reasonRequired');
  return ctx.tx(async (tx) => {
    const c = await tx.certificate.findFirst({ where: { AND: [scopeWhere(ctx.user, 'certificates', 'certificate'), { id: input.id }] }, include });
    if (!c) throw new NotFoundError();
    assertTransition(CERTIFICATE, c.status, 'REVOKED');
    await tx.certificate.update({ where: { id: c.id }, data: { status: 'REVOKED', revokedAt: new Date(), revokeReason: input.reason } });
    await audit(tx, { actor: ctx.user, module: 'certificates', action: 'certificate.revoke', entityType: 'Certificate', entityId: c.id, before: { status: c.status }, after: { status: 'REVOKED' }, reason: input.reason, meta: ctx.meta });
    await notify(tx, { userId: c.enrollment.student.userId, type: 'certificate.revoked', title: c.number ?? '' });
  });
}

/** Public verification (M13): minimal fields only. Caller handles tenant resolution + rate limiting. */
export async function verifyCertificate(db: Tx | UserCtx['db'], code: string) {
  if (!/^[A-Z0-9]{6,16}$/.test(code)) return null;
  const c = await db.certificate.findFirst({
    where: { verificationCode: code, status: { in: ['ISSUED', 'HANDED_OVER', 'REVOKED'] } },
    select: { number: true, status: true, issuedAt: true, enrollment: { select: { student: { select: { nameAr: true, nameEn: true } }, group: { select: { level: { select: { nameAr: true, nameEn: true, program: { select: { nameAr: true, nameEn: true } } } } } } } } },
  });
  if (!c) return null;
  return {
    number: c.number,
    valid: c.status !== 'REVOKED',
    issuedAt: c.issuedAt,
    name: { ar: c.enrollment.student.nameAr, en: c.enrollment.student.nameEn },
    program: { ar: c.enrollment.group.level.program.nameAr, en: c.enrollment.group.level.program.nameEn },
    level: { ar: c.enrollment.group.level.nameAr, en: c.enrollment.group.level.nameEn },
  };
}
