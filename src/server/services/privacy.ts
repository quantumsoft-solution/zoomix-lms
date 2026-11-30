/**
 * PDPL data-subject procedure (Egypt Law 151/2020, docs/12 §4.5).
 *  - Export: everything the academy holds about ONE student → ZIP (data.json + uploaded files) as a tracked job.
 *  - Erasure: anonymize identifiers; keep the records the academy must retain (enrollments, payments, receipts,
 *    grades, certificates) linked to the anonymized profile; delete uploaded files, messages and sessions.
 *  - Retention: students inactive for 5 years are anonymized by the daily job.
 * Admin only, step-up at the action layer, audited. OWNS: nothing (writes go through the owning services).
 */
import type { UserCtx } from '../ctx';
import type { Tx } from '../db/prisma';
import { tenantTx } from '../db/prisma';
import { assertCan, NotFoundError } from '../auth/permissions';
import { scopeWhere } from '../auth/scope';
import { audit } from '../audit/audit';
import { DomainError } from '../core/errors';
import { decryptField } from '../security/crypto';
import { handlers, tracked } from '../jobs/handlers';
import { startTrackedJob } from '../jobs/enqueue';
import { buildZip } from '../storage/zip';
import { deleteTenantObject, getTenantObject, makeKey, putTenantObject } from '../storage/storage';
import { limit } from '../security/rate-limit';
import { log } from '../observability/logger';
import { anonymizeStudentTx } from './users';
import { redactMessagesByTx } from './messaging';
import { redactStudentWorkTx } from './assessments';
import { redactStudentProjectsTx } from './final-projects';

export const OWNS = [] as const;
export const RETENTION_YEARS = 5;

function assertAdmin(ctx: UserCtx) {
  assertCan(ctx.user, 'users', 'update');
  if (ctx.user.role !== 'ADMIN') throw new DomainError('forbidden', {}, 403);
  // support staff never export or erase personal data on the academy's behalf (docs/15 §5)
  if (ctx.user.impersonatorId) throw new DomainError('forbidden', {}, 403);
}

async function scopedStudent(ctx: UserCtx, studentProfileId: string) {
  const sp = await ctx.db.studentProfile.findFirst({ where: { AND: [scopeWhere(ctx.user, 'users', 'student'), { id: studentProfileId }] } });
  if (!sp) throw new NotFoundError();
  return sp;
}

const fileKeys = (v: unknown) => ((v as { key?: string }[] | null) ?? []).map((f) => f.key).filter((k): k is string => !!k);

/** Everything about one student (read-only). Exported for tests. */
export async function collectStudentData(tx: Tx, studentProfileId: string) {
  const sp = await tx.studentProfile.findFirstOrThrow({ where: { id: studentProfileId }, include: { user: { select: { email: true, phone: true, locale: true, createdAt: true, lastLoginAt: true } }, homeBranch: { select: { code: true, nameEn: true } } } });
  const userId = sp.userId;
  const enrollments = await tx.enrollment.findMany({ where: { studentId: sp.id }, include: { group: { select: { code: true } }, attendance: { select: { status: true, recordedAt: true, session: { select: { index: true, startAt: true } } } }, feePlan: { include: { installments: true, payments: { include: { receipt: { select: { number: true } } } } } }, certificate: true }, take: 500 });
  const [grades, submissions, attempts, projects, requests, placements, waiting, followUps, surveys, messages, notifications, sessions] = await Promise.all([
    tx.gradeEntry.findMany({ where: { studentId: sp.id, status: 'APPROVED' }, select: { groupId: true, componentKey: true, scorePercent: true, approvedAt: true }, take: 5000 }),
    tx.submission.findMany({ where: { studentId: sp.id }, select: { assignmentId: true, text: true, link: true, files: true, submittedAt: true, isLate: true, score: true, feedback: true }, take: 5000 }),
    tx.examAttempt.findMany({ where: { studentId: sp.id }, select: { examId: true, startedAt: true, submittedAt: true, totalScore: true, status: true }, take: 5000 }),
    tx.finalProjectSubmission.findMany({ where: { studentId: sp.id }, select: { groupId: true, files: true, link: true, notes: true, submittedAt: true, status: true }, take: 100 }),
    tx.registrationRequest.findMany({ where: { studentId: sp.id }, select: { source: true, createdAt: true, status: true, consentAt: true }, take: 100 }),
    tx.placementTest.findMany({ where: { studentId: sp.id }, take: 100 }),
    tx.waitingListEntry.findMany({ where: { studentId: sp.id }, take: 100 }),
    tx.followUpNote.findMany({ where: { studentId: sp.id }, select: { note: true, createdAt: true }, take: 1000 }),
    tx.surveyResponse.findMany({ where: { studentId: sp.id }, select: { roundId: true, answers: true, submittedAt: true }, take: 1000 }),
    tx.message.findMany({ where: { senderId: userId }, select: { threadId: true, body: true, attachments: true, sentAt: true }, take: 10_000 }),
    tx.notification.findMany({ where: { userId }, select: { type: true, title: true, createdAt: true }, take: 2000, orderBy: { createdAt: 'desc' } }),
    tx.authSession.findMany({ where: { userId }, select: { createdAt: true, lastSeenAt: true, ip: true, userAgent: true }, take: 100 }),
  ]);
  const data = {
    exportedAt: new Date().toISOString(),
    profile: {
      studentCode: sp.studentCode, nameAr: sp.nameAr, nameEn: sp.nameEn, birthDate: sp.birthDate, gender: sp.gender,
      nationalId: sp.nationalIdEnc ? decryptField(sp.nationalIdEnc) : null, guardianName: sp.guardianName, guardianPhone: sp.guardianPhone,
      source: sp.source, homeBranch: sp.homeBranch, consentAt: sp.consentAt, consentBy: sp.consentBy, consentVersion: sp.consentVersion, createdAt: sp.createdAt,
      account: sp.user,
    },
    enrollments, grades, submissions, examAttempts: attempts, finalProjects: projects, registrationRequests: requests, placementTests: placements,
    waitingList: waiting, followUpNotes: followUps, surveyResponses: surveys, messages, notifications, sessions,
  };
  const keys = [...submissions.flatMap((s) => fileKeys(s.files)), ...projects.flatMap((p) => fileKeys(p.files)), ...messages.flatMap((m) => fileKeys(m.attachments))];
  return { data, keys, userId };
}

/** Admin requests the export (action layer requires step-up). */
export async function requestStudentExport(ctx: UserCtx, studentProfileId: string) {
  assertAdmin(ctx);
  const sp = await scopedStudent(ctx, studentProfileId);
  if ((await limit(ctx.academyId, 'export', ctx.user.id)).limited) throw new DomainError('rateLimited', {}, 429);
  const job = await startTrackedJob(ctx.academyId, 'privacy.export', ctx.user.id, { studentProfileId: sp.id });
  await audit(ctx.db, { actor: ctx.user, module: 'users', action: 'privacy.export', entityType: 'StudentProfile', entityId: sp.id, after: { jobId: job.id }, meta: ctx.meta });
  log.security('export.started', { academyId: ctx.academyId, userId: ctx.user.id, kind: 'privacy.export' });
  return { jobId: job.id };
}

export async function runStudentExport(academyId: string, jobId: string) {
  await tracked(academyId, jobId, async (progress) => {
    const job = await tenantTx(academyId, (tx) => tx.backgroundJob.findFirstOrThrow({ where: { id: jobId } }));
    const { studentProfileId } = job.input as { studentProfileId: string };
    const { data, keys } = await tenantTx(academyId, (tx) => collectStudentData(tx, studentProfileId), { timeout: 60_000 });
    await progress(40);
    const files: { name: string; data: Buffer }[] = [{ name: 'data.json', data: Buffer.from(JSON.stringify(data, null, 2)) }];
    for (const k of keys) {
      const body = await getTenantObject(academyId, k).catch(() => null);
      if (body) files.push({ name: `files/${k.slice(academyId.length + 1)}`, data: body });
    }
    const zip = buildZip(files);
    const key = makeKey(academyId, 'exports', 'zip');
    await putTenantObject(academyId, key, zip, 'application/zip');
    return { key, filename: `student-data-${data.profile.studentCode}.zip`, bytes: zip.length, files: files.length - 1 };
  });
}

/** Erasure on request (action layer requires step-up + reason). Irreversible: identifiers are overwritten. */
export async function eraseStudent(ctx: UserCtx, input: { studentProfileId: string; reason: string; confirmCode: string }) {
  assertAdmin(ctx);
  const sp = await scopedStudent(ctx, input.studentProfileId);
  if (input.reason.trim().length < 10) throw new DomainError('reasonRequired');
  if (input.confirmCode.trim() !== sp.studentCode) throw new DomainError('confirmMismatch');
  if (sp.anonymizedAt) throw new DomainError('invalidTransition', { from: 'ANONYMIZED', to: 'ANONYMIZED' }, 409);
  const active = await ctx.db.enrollment.count({ where: { studentId: sp.id, status: 'ACTIVE' } });
  if (active) throw new DomainError('activeEnrollment', { count: active }, 409); // withdraw first (keeps dues consistent)
  const keys = await ctx.tx(async (tx) => {
    const k = await eraseStudentTx(tx, sp.id, 'request');
    await audit(tx, { actor: ctx.user, module: 'users', action: 'privacy.erase', entityType: 'StudentProfile', entityId: sp.id, before: { studentCode: sp.studentCode }, after: { anonymized: true, files: k.length }, reason: input.reason, meta: ctx.meta });
    return k;
  });
  for (const k of keys) await deleteTenantObject(ctx.academyId, k).catch(() => 0);
  return { erased: true, files: keys.length };
}

/** Shared by erasure and retention: returns the file keys to delete after commit. */
async function eraseStudentTx(tx: Tx, studentProfileId: string, reason: 'request' | 'retention') {
  const res = await anonymizeStudentTx(tx, studentProfileId, reason);
  if (!res) return [];
  const keys = [...(await redactStudentWorkTx(tx, studentProfileId)), ...(await redactStudentProjectsTx(tx, studentProfileId)), ...(await redactMessagesByTx(tx, res.userId))];
  await tx.authSession.deleteMany({ where: { userId: res.userId } });
  await tx.recoveryCode.deleteMany({ where: { userId: res.userId } });
  await tx.passwordResetToken.deleteMany({ where: { userId: res.userId } });
  await tx.emailVerification.deleteMany({ where: { userId: res.userId } });
  await tx.notification.deleteMany({ where: { userId: res.userId } });
  return keys;
}

/**
 * Retention (daily): students with no enrollment activity for RETENTION_YEARS and no active/open enrollment
 * are anonymized. Bounded per run; audited as the system actor.
 */
export async function retentionSweepTx(tx: Tx, now = new Date(), max = 200) {
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - RETENTION_YEARS);
  const due = await tx.studentProfile.findMany({
    where: {
      anonymizedAt: null,
      createdAt: { lt: cutoff },
      enrollments: { none: { OR: [{ status: 'ACTIVE' }, { updatedAt: { gte: cutoff } }] } },
      user: { OR: [{ lastLoginAt: null }, { lastLoginAt: { lt: cutoff } }] },
    },
    select: { id: true },
    take: max,
  });
  await tx.authSession.deleteMany({ where: { absoluteExpiresAt: { lt: new Date(now.getTime() - 86400_000) } } }); // expired sessions
  const keys: string[] = [];
  for (const s of due) {
    keys.push(...(await eraseStudentTx(tx, s.id, 'retention')));
    await audit(tx, { actor: null, module: 'users', action: 'privacy.retention', entityType: 'StudentProfile', entityId: s.id, after: { anonymized: true }, reason: `inactive ≥ ${RETENTION_YEARS} years` });
  }
  return { anonymized: due.length, keys };
}

handlers['privacy.export'] = async (p) => runStudentExport(p.academyId, String(p.jobId));
