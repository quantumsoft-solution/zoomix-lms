import { beforeAll, describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { rootPrisma, tenantDb, tenantTx } from '@/server/db/prisma';
import { decideCertificate, handOver, listCertificates, nominate, refreshEligibility, revokeCertificate, verifyCertificate } from '@/server/services/certificates';
import { createCycle, cycleResults, myKpis, publishCycle, runCalculation, saveDefinition, saveHeadReview } from '@/server/services/kpis';
import { DEFAULT_WEIGHTS } from '@/server/services/kpi-calc';
import { createRound, myOpenSurveys, roundResults, saveTemplate, submitSurvey } from '@/server/services/surveys';
import { createAnnouncement, myAnnouncements } from '@/server/services/announcements';
import { runReport, runReportExport, startReportExport } from '@/server/services/reports';
import { computeDailyStatsTx, dashboardStats } from '@/server/services/stats';
import { endImpersonation, redeemImpersonation, startImpersonation } from '@/server/platform/support';
import { purgeTenant, runTenantExport, startTenantExport } from '@/server/platform/tenant-data';
import { storage } from '@/server/storage/storage';
import { encryptField } from '@/server/security/crypto';
import { generateTotpSecret, hotp, timeStep } from '@/server/security/totp';
import { createAcademy, createBranch, createUser } from '../helpers/factory';
import { ctxFor, rejectsWith } from '../helpers/ctx';

const SCHEME = [
  { key: 'assignments', nameAr: 'و', nameEn: 'A', type: 'ASSIGNMENTS', weight: 40 },
  { key: 'finalProject', nameAr: 'م', nameEn: 'F', type: 'FINAL_PROJECT', weight: 50 },
  { key: 'attendance', nameAr: 'ح', nameEn: 'T', type: 'ATTENDANCE', weight: 10 },
];
const DAY = 86400_000;
let A: string, nc: string, he: string, group: string;
let karim: string, sara: string, head: string, admin: string, manager: string, recNC: string, recHE: string;
let good: string, weak: string, good2: string, other: string; // student user ids
const enr: Record<string, string> = {};

beforeAll(async () => {
  A = (await createAcademy()).id;
  nc = (await createBranch(A, 'NC')).id;
  he = (await createBranch(A, 'HE')).id;
  karim = (await createUser(A, 'INSTRUCTOR')).id;
  sara = (await createUser(A, 'INSTRUCTOR')).id;
  head = (await createUser(A, 'HEAD_INSTRUCTOR', { supervisesAll: true })).id;
  admin = (await createUser(A, 'ADMIN')).id;
  manager = (await createUser(A, 'MANAGER')).id;
  recNC = (await createUser(A, 'RECEPTIONIST', { branchId: nc })).id;
  recHE = (await createUser(A, 'RECEPTIONIST', { branchId: he })).id;
  good = (await createUser(A, 'STUDENT', { branchId: nc })).id;
  weak = (await createUser(A, 'STUDENT', { branchId: nc })).id;
  good2 = (await createUser(A, 'STUDENT', { branchId: nc })).id;
  other = (await createUser(A, 'STUDENT', { branchId: he })).id;
  await tenantTx(A, async (tx) => {
    const p = await tx.program.create({ data: { code: 'GD', slug: 'gd', nameAr: 'تصميم', nameEn: 'Design' } });
    const l = await tx.level.create({ data: { programId: p.id, order: 1, nameAr: 'م1', nameEn: 'L1', durationWeeks: 2, sessionsCount: 4, defaultCapacity: 10, price: 100000, gradeScheme: SCHEME as never } });
    const start = new Date(Date.now() - 20 * DAY);
    const g = await tx.group.create({ data: { code: 'G-GD1-NC-50', levelId: l.id, branchId: nc, deliveryMode: 'IN_PERSON', capacity: 10, instructorId: karim, startDate: start, endDate: new Date(Date.now() - 3 * DAY), schedulePattern: [], gradeSchemeSnapshot: SCHEME as never, status: 'COMPLETED' } });
    group = g.id;
    await tx.group.create({ data: { code: 'G-GD1-HE-51', levelId: l.id, branchId: he, deliveryMode: 'IN_PERSON', capacity: 10, instructorId: sara, startDate: start, schedulePattern: [], gradeSchemeSnapshot: SCHEME as never, status: 'RUNNING' } });
    const sessions = [];
    for (let i = 0; i < 4; i++) {
      const st = new Date(start.getTime() + i * 4 * DAY);
      sessions.push(await tx.session.create({ data: { groupId: g.id, index: i + 1, date: st, startAt: st, endAt: new Date(st.getTime() + 2 * 3600_000), instructorId: karim, status: 'HELD', actualStartAt: new Date(st.getTime() + (i === 3 ? 20 : 2) * 60_000) } }));
    }
    const r = await tx.rubric.create({ data: { name: 'R', criteria: { create: [{ nameAr: 'x', nameEn: 'x', maxScore: 10, weight: 100 }] } } });
    const brief = await tx.finalProjectBrief.create({ data: { levelId: l.id, titleAr: 'م', titleEn: 'P', description: 'd', rubricId: r.id } });
    for (const [name, uid] of Object.entries({ good, weak, good2 })) {
      const sp = await tx.studentProfile.findFirstOrThrow({ where: { userId: uid } });
      const e = await tx.enrollment.create({ data: { studentId: sp.id, groupId: g.id, status: 'COMPLETED' } });
      enr[name] = e.id;
      for (const [i, s] of sessions.entries()) await tx.attendance.create({ data: { sessionId: s.id, enrollmentId: e.id, status: name === 'weak' && i < 2 ? 'ABSENT' : 'PRESENT', mode: 'IN_PERSON', recordedById: karim } });
      await tx.gradeEntry.create({ data: { groupId: g.id, studentId: sp.id, componentKey: 'assignments', sourceType: 'ASSIGNMENT', sourceId: 'a1', scorePercent: name === 'weak' ? 40 : 85, status: 'APPROVED', enteredById: karim, approvedById: head } });
      const sub = await tx.finalProjectSubmission.create({ data: { groupId: g.id, briefId: brief.id, studentId: sp.id, version: 1, status: 'APPROVED', submittedAt: new Date(Date.now() - 6 * DAY) } });
      await tx.finalProjectEvaluation.create({ data: { submissionId: sub.id, evaluatorId: karim, scores: {}, totalPercent: name === 'weak' ? 50 : 90, passed: name !== 'weak', headDecision: 'APPROVED', headReviewerId: head } });
      await tx.gradeEntry.create({ data: { groupId: g.id, studentId: sp.id, componentKey: 'finalProject', sourceType: 'FINAL_PROJECT', sourceId: 'final', scorePercent: name === 'weak' ? 50 : 90, status: 'APPROVED', enteredById: karim, approvedById: head } });
      const fp = await tx.feePlan.create({ data: { enrollmentId: e.id, listPrice: 100000, netAmount: 100000, discountType: 'NONE', discountValue: 0, discountStatus: 'NONE', planType: 'INSTALLMENTS', installmentsCount: 2 } });
      await tx.installment.create({ data: { feePlanId: fp.id, number: 1, dueDate: new Date(Date.now() - 40 * DAY), amount: 50000, paidAmount: 50000, status: 'PAID' } });
      await tx.installment.create({ data: { feePlanId: fp.id, number: 2, dueDate: new Date(Date.now() - 5 * DAY), amount: 50000, paidAmount: 0, status: 'OVERDUE' } });
    }
    const op = await tx.studentProfile.findFirstOrThrow({ where: { userId: other } });
    const fpo = await tx.feePlan.create({ data: { enrollment: { create: { studentId: op.id, groupId: (await tx.group.findFirstOrThrow({ where: { code: 'G-GD1-HE-51' } })).id } }, listPrice: 1, netAmount: 1000, discountType: 'NONE', discountValue: 0, discountStatus: 'NONE', planType: 'FULL', installmentsCount: 1 } });
    await tx.installment.create({ data: { feePlanId: fpo.id, number: 1, dueDate: new Date(Date.now() - 9 * DAY), amount: 1000, paidAmount: 0, status: 'OVERDUE' } });
  });
});

describe('M13 certificates — eligibility → nominate → approve/issue → hand over → revoke → verify', () => {
  let goodCert: string, good2Cert: string, code: string;
  it('eligibility: attendance ≥ 75%, grade ≥ 60, final project approved & passed', async () => {
    const r = await refreshEligibility(await ctxFor(A, head), group);
    expect(r.created).toBe(2); // weak: attendance 50% & failed project
    const list = await listCertificates(await ctxFor(A, head), { status: ['ELIGIBLE'] });
    expect(list.map((c) => c.enrollmentId).sort()).toEqual([enr.good, enr.good2].sort());
    goodCert = list.find((c) => c.enrollmentId === enr.good)!.id;
    good2Cert = list.find((c) => c.enrollmentId === enr.good2)!.id;
    expect(await refreshEligibility(await ctxFor(A, head), group)).toMatchObject({ created: 0 }); // idempotent
  });
  it('only the Head nominates; the Manager decides; students see nothing before issue', async () => {
    await rejectsWith(nominate(await ctxFor(A, manager), [goodCert]), 'ForbiddenError');
    await rejectsWith(nominate(await ctxFor(A, recNC), [goodCert]), 'ForbiddenError');
    await nominate(await ctxFor(A, head), [goodCert, good2Cert]);
    await rejectsWith(decideCertificate(await ctxFor(A, head), { id: goodCert, approve: true }), 'ForbiddenError');
    expect(await listCertificates(await ctxFor(A, good))).toHaveLength(0);
  });
  it('approval issues a gapless number + verification code; rejection needs a reason', async () => {
    const r = await decideCertificate(await ctxFor(A, manager), { id: goodCert, approve: true });
    expect(r.number).toBe(`CERT-${new Date().getUTCFullYear()}-000001`);
    await rejectsWith(decideCertificate(await ctxFor(A, manager), { id: good2Cert, approve: false }), 'DomainError', 'reasonRequired');
    await decideCertificate(await ctxFor(A, manager), { id: good2Cert, approve: false, reason: 'Pending ID check' });
    const mine = await listCertificates(await ctxFor(A, good));
    expect(mine).toHaveLength(1);
    code = mine[0].verificationCode!;
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{10}$/);
  });
  it('hand over: own-branch receptionist only', async () => {
    await rejectsWith(handOver(await ctxFor(A, recHE), { id: goodCert, toName: 'x' }), 'NotFoundError');
    await handOver(await ctxFor(A, recNC), { id: goodCert, toName: 'الطالب نفسه' });
    expect((await tenantDb(A).certificate.findFirstOrThrow({ where: { id: goodCert } })).status).toBe('HANDED_OVER');
  });
  it('public verify shows minimal fields; revoke is Admin-only, audited, and shows "revoked"', async () => {
    const v = await verifyCertificate(tenantDb(A), code);
    expect(Object.keys(v!).sort()).toEqual(['issuedAt', 'level', 'name', 'number', 'program', 'valid']);
    expect(v!.valid).toBe(true);
    expect(await verifyCertificate(tenantDb(A), 'ZZZZZZZZZZ')).toBeNull();
    expect(await verifyCertificate(tenantDb(A), "x' OR 1=1")).toBeNull();
    await rejectsWith(revokeCertificate(await ctxFor(A, manager), { id: goodCert, reason: 'fraud' }), 'ForbiddenError');
    await revokeCertificate(await ctxFor(A, admin), { id: goodCert, reason: 'Duplicate record' });
    expect((await verifyCertificate(tenantDb(A), code))!.valid).toBe(false);
    expect(await tenantDb(A).auditLog.count({ where: { action: 'certificate.revoke', entityId: goodCert } })).toBe(1);
  });
});

describe('M17 surveys', () => {
  let round: string;
  it('one response per student; aggregates hidden below 3; never individual answers', async () => {
    const h = await ctxFor(A, head);
    const t = await saveTemplate(h, { title: 'Mid', isActive: true, questions: [{ id: 'q1', type: 'RATING', textAr: 'ش', textEn: 'Clear' }, { id: 'c', type: 'COMMENT', textAr: 'ت', textEn: 'Comment' }] });
    await tenantDb(A).enrollment.updateMany({ where: { groupId: group }, data: { status: 'ACTIVE' } }); // round on a live group
    round = (await createRound(h, { templateId: t.id, groupId: group, opensAt: new Date(Date.now() - 1000), closesAt: new Date(Date.now() + DAY) })).id;
    expect((await myOpenSurveys(await ctxFor(A, good))).map((r) => r.id)).toEqual([round]);
    await submitSurvey(await ctxFor(A, good), { roundId: round, answers: { q1: 5, c: 'ممتاز' } });
    await rejectsWith(submitSurvey(await ctxFor(A, good), { roundId: round, answers: { q1: 5 } }), 'DomainError', 'alreadySubmitted');
    await rejectsWith(submitSurvey(await ctxFor(A, other), { roundId: round, answers: { q1: 1 } }), 'NotFoundError');
    await submitSurvey(await ctxFor(A, weak), { roundId: round, answers: { q1: 4 } });
    expect((await roundResults(await ctxFor(A, karim), round)).result).toEqual({ count: 2, hidden: true });
    await rejectsWith(roundResults(await ctxFor(A, sara), round), 'NotFoundError');
    await submitSurvey(await ctxFor(A, good2), { roundId: round, answers: { q1: 3 } });
    const r = await roundResults(await ctxFor(A, karim), round);
    expect(r.result).toMatchObject({ count: 3, hidden: false, overall: 4 });
    expect(JSON.stringify(r)).not.toMatch(/studentId|userId/);
    await tenantDb(A).surveyRound.update({ where: { id: round }, data: { closesAt: new Date(Date.now() - 1000) } }); // closed inside the KPI window
    await tenantDb(A).enrollment.updateMany({ where: { groupId: group }, data: { status: 'COMPLETED' } });
  });
});

describe('M16 KPIs', () => {
  let cycle: string;
  it('only the Head defines (weights = 100); each save is a new version', async () => {
    const ws = Object.entries(DEFAULT_WEIGHTS).map(([key, weight]) => ({ key: key as keyof typeof DEFAULT_WEIGHTS, weight }));
    await rejectsWith(saveDefinition(await ctxFor(A, manager), { cycleType: 'QUARTERLY', indicators: ws }), 'ForbiddenError');
    await rejectsWith(saveDefinition(await ctxFor(A, head), { cycleType: 'QUARTERLY', indicators: [{ key: 'punctuality', weight: 90 }] }), 'DomainError', 'weightsMustSum100');
    expect((await saveDefinition(await ctxFor(A, head), { cycleType: 'QUARTERLY', indicators: ws })).version).toBe(1);
    cycle = (await createCycle(await ctxFor(A, head), { name: 'Q', startDate: new Date(Date.now() - 30 * DAY), endDate: new Date() })).id;
  });
  it('calculation: indicators with drill-down IDs; missing ones excluded; peer rank', async () => {
    await runCalculation(A, cycle);
    const { results } = await cycleResults(await ctxFor(A, head), cycle);
    const k = results.find((r) => r.instructorId === karim)!;
    const s = k.indicatorScores as Record<string, { raw: number; normalized: number; sources: string[] } | null>;
    expect(s.punctuality!.normalized).toBe(75); // 3 of 4 on time (one +20 min)
    expect(s.punctuality!.sources).toHaveLength(4);
    expect(s.attendance!.normalized).toBeCloseTo(83.33, 1); // (100 + 50 + 100) / 3
    expect(s.finalProject!.normalized).toBeCloseTo(66.67, 1);
    expect(s.feedback!.normalized).toBe(75); // avg 4 → 75
    expect(s.headReview).toBeNull();
    expect(k.rankInPeer).toBe(1);
    expect(k.totalScore).toBeGreaterThan(0);
  });
  it('head review re-totals; publish; instructor sees only own published results', async () => {
    expect((await myKpis(await ctxFor(A, karim))).rows).toHaveLength(0);
    const { results } = await cycleResults(await ctxFor(A, head), cycle);
    const k = results.find((r) => r.instructorId === karim)!;
    await saveHeadReview(await ctxFor(A, head), { resultId: k.id, parts: { preparation: 25, delivery: 25, engagement: 25, management: 25 } });
    const after = await tenantDb(A).kpiResult.findFirstOrThrow({ where: { id: k.id } });
    expect(after.manualReviewScore).toBe(100);
    expect(after.totalScore).not.toBe(k.totalScore);
    await rejectsWith(publishCycle(await ctxFor(A, karim), cycle), 'ForbiddenError');
    await publishCycle(await ctxFor(A, head), cycle);
    const mine = await myKpis(await ctxFor(A, karim));
    expect(mine.rows.map((r) => r.instructorId)).toEqual([karim]);
    expect((await myKpis(await ctxFor(A, sara))).rows).toHaveLength(0);
    await rejectsWith(saveHeadReview(await ctxFor(A, head), { resultId: k.id, parts: { preparation: 1, delivery: 1, engagement: 1, management: 1 } }), 'DomainError', 'invalidTransition');
  });
});

describe('M14 announcements', () => {
  it('instructor → own group students only; feed respects audience', async () => {
    await tenantDb(A).enrollment.updateMany({ where: { groupId: group }, data: { status: 'ACTIVE' } });
    const r = await createAnnouncement(await ctxFor(A, karim), { title: 'Studio open', body: 'Saturday', audience: { groupIds: [group] } });
    expect(r.recipients).toBe(3);
    await rejectsWith(createAnnouncement(await ctxFor(A, sara), { title: 'x', body: 'y', audience: { groupIds: [group] } }), 'ForbiddenError');
    await rejectsWith(createAnnouncement(await ctxFor(A, karim), { title: 'x', body: 'y', audience: { groupIds: [group] }, pinned: true }), 'ForbiddenError');
    expect((await myAnnouncements(await ctxFor(A, good))).map((a) => a.title)).toContain('Studio open');
    expect((await myAnnouncements(await ctxFor(A, other))).map((a) => a.title)).not.toContain('Studio open');
    await createAnnouncement(await ctxFor(A, manager), { title: 'Holiday', body: 'Closed Friday', audience: {}, pinned: true });
    expect((await myAnnouncements(await ctxFor(A, other)))[0].title).toBe('Holiday');
    await tenantDb(A).enrollment.updateMany({ where: { groupId: group }, data: { status: 'COMPLETED' } });
  });
});

describe('M15 reports & dashboard stats', () => {
  it('receptionist: no academic reports; overdue scoped to own branch', async () => {
    await rejectsWith(runReport(await ctxFor(A, recNC), 'academic', {}), 'NotFoundError');
    await rejectsWith(runReport(await ctxFor(A, recNC), 'kpis', {}), 'NotFoundError');
    const o = await runReport(await ctxFor(A, recNC), 'overdue', {});
    expect(o.rows).toHaveLength(3);
    expect(o.rows.every((r) => r.group === 'G-GD1-NC-50')).toBe(true);
    expect((await runReport(await ctxFor(A, recHE), 'overdue', {})).rows).toHaveLength(1);
  });
  it('instructor: attendance & academic for own groups only; student: own attendance only', async () => {
    expect((await runReport(await ctxFor(A, karim), 'attendance', {})).rows.map((r) => r.group)).toEqual(['G-GD1-NC-50']);
    expect((await runReport(await ctxFor(A, sara), 'attendance', {})).rows).toHaveLength(0);
    const ac = await runReport(await ctxFor(A, karim), 'academic', {});
    expect(ac.rows[0]).toMatchObject({ group: 'G-GD1-NC-50', students: 3 });
    const st = await runReport(await ctxFor(A, weak), 'attendance', {});
    expect(st.rows[0]).toMatchObject({ marks: 4, absent: 2 });
    await rejectsWith(runReport(await ctxFor(A, weak), 'revenue', {}), 'NotFoundError');
  });
  it('export job: requester scope, formula-injection-safe cells', async () => {
    await tenantDb(A).studentProfile.updateMany({ where: { userId: weak }, data: { nameAr: '=HYPERLINK("http://evil","x")' } });
    const ctx = await ctxFor(A, recNC);
    const { jobId } = await startReportExport(ctx, 'overdue', {});
    await runReportExport(A, jobId);
    const job = await tenantDb(A).backgroundJob.findFirstOrThrow({ where: { id: jobId } });
    expect(job.status).toBe('DONE');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await storage().get((job.result as { key: string }).key))! as never);
    const cells = wb.worksheets[0].getColumn(1).values.map(String);
    expect(cells.some((c) => c.startsWith("'=HYPERLINK"))).toBe(true);
    expect(cells.some((c) => c.startsWith('=HYPERLINK'))).toBe(false);
  });
  it('daily stats are materialized and read back', async () => {
    await tenantTx(A, (tx) => computeDailyStatsTx(tx, A));
    expect(await tenantDb(A).dailyStat.count()).toBe(3); // ALL + 2 branches
    const s = await dashboardStats(await ctxFor(A, manager));
    expect(s!.metrics.overdueCount).toBe(4);
    expect(s!.metrics.revenue12).toHaveLength(12);
  });
});

describe('platform: support session & tenant lifecycle (docs/15 §5, §8)', () => {
  it('impersonation: TOTP step-up, single-use 2-minute code, flagged session, admins notified, end', async () => {
    const secret = generateTotpSecret();
    const op = await rootPrisma.platformUser.create({ data: { email: `sup-${Date.now()}@q.dev`, passwordHash: 'x', nameAr: 'د', nameEn: 'S', totpSecretEnc: encryptField(secret), totpEnabledAt: new Date() } });
    await expect(startImpersonation({ id: op.id }, { academyId: A, targetUserId: admin, reason: 'Ticket #42 — fix settings', minutes: 30, code: '000000' })).rejects.toThrow();
    await expect(startImpersonation({ id: op.id }, { academyId: A, targetUserId: manager, reason: 'Ticket #42 — fix settings', minutes: 30, code: hotp(secret, timeStep()) })).rejects.toThrow(); // only ADMIN targets
    const g = await startImpersonation({ id: op.id }, { academyId: A, targetUserId: admin, reason: 'Ticket #42 — fix settings', minutes: 30, code: hotp(secret, timeStep() + 1) });
    expect(await redeemImpersonation(B_ID(), g.code)).toBeNull(); // other academy
    const s = await redeemImpersonation(A, g.code);
    expect(s).not.toBeNull();
    expect(await redeemImpersonation(A, g.code)).toBeNull(); // single use
    const sess = await tenantDb(A).authSession.findFirstOrThrow({ where: { impersonationGrantId: g.grantId } });
    expect(sess).toMatchObject({ userId: admin, impersonatorId: op.id });
    expect(sess.absoluteExpiresAt!.getTime()).toBeLessThanOrEqual(Date.now() + 30 * 60_000 + 1000);
    expect(await tenantDb(A).notification.count({ where: { userId: admin, type: 'support.started' } })).toBe(1);
    await endImpersonation(A, g.grantId);
    expect(await tenantDb(A).authSession.count({ where: { impersonationGrantId: g.grantId } })).toBe(0);
    expect(await tenantDb(A).notification.count({ where: { userId: admin, type: 'support.ended' } })).toBe(1);
    expect(await rootPrisma.platformAuditLog.count({ where: { entityId: g.grantId } })).toBe(2);
  });

  it('export ZIP then purge after the grace period; other academies untouched', async () => {
    const C = (await createAcademy()).id;
    const cb = (await createBranch(C, 'CC')).id;
    const ci = (await createUser(C, 'INSTRUCTOR')).id;
    const cs = (await createUser(C, 'STUDENT', { branchId: cb })).id;
    await createUser(C, 'ADMIN');
    await tenantTx(C, async (tx) => {
      const p = await tx.program.create({ data: { code: 'X', slug: 'x', nameAr: 'x', nameEn: 'x' } });
      const l = await tx.level.create({ data: { programId: p.id, order: 1, nameAr: 'x', nameEn: 'x', durationWeeks: 1, sessionsCount: 1, defaultCapacity: 5, price: 1, gradeScheme: [] } });
      const g = await tx.group.create({ data: { code: 'G-X', levelId: l.id, branchId: cb, deliveryMode: 'ONLINE', capacity: 5, instructorId: ci, startDate: new Date(), schedulePattern: [], gradeSchemeSnapshot: [], status: 'RUNNING' } });
      const s1 = await tx.session.create({ data: { groupId: g.id, index: 1, date: new Date(), startAt: new Date(), endAt: new Date(Date.now() + 3600_000), status: 'CANCELLED' } });
      await tx.session.create({ data: { groupId: g.id, index: 2, date: new Date(), startAt: new Date(), endAt: new Date(Date.now() + 3600_000), makeupOfSessionId: s1.id, status: 'MAKEUP' } });
      const sp = await tx.studentProfile.findFirstOrThrow({ where: { userId: cs } });
      const e = await tx.enrollment.create({ data: { studentId: sp.id, groupId: g.id } });
      await tx.attendance.create({ data: { sessionId: s1.id, enrollmentId: e.id, status: 'PRESENT', mode: 'ONLINE', recordedById: ci } });
      await tx.auditLog.create({ data: { actorId: ci, module: 'groups', action: 'x', entityType: 'Group', entityId: g.id } });
    });
    await storage().put(`${C}/content/f.pdf`, Buffer.from('%PDF-1.4'), 'application/pdf');
    const job = await startTenantExport(C, null);
    await runTenantExport(C, job.id);
    const done = await tenantDb(C).backgroundJob.findFirstOrThrow({ where: { id: job.id } });
    const zip = await storage().get((done.result as { key: string }).key);
    expect(zip!.readUInt32LE(0)).toBe(0x04034b50);
    const text = zip!.toString('latin1');
    expect(text).toContain('data/Group.json');
    expect(text).toContain('files/content/f.pdf');
    expect(text).not.toContain('data/AuthSession.json');
    expect(text).not.toContain('passwordHash');

    await expect(purgeTenant(C)).rejects.toThrow(/not due/);
    await rootPrisma.academy.update({ where: { id: C }, data: { status: 'PENDING_DELETION', deletionScheduledAt: new Date(Date.now() - 1000) } });
    const aGroups = await tenantDb(A).group.count();
    await purgeTenant(C);
    const db = tenantDb(C);
    expect(await db.group.count()).toBe(0);
    expect(await db.session.count()).toBe(0);
    expect(await db.studentProfile.count()).toBe(0);
    expect(await db.auditLog.count()).toBe(1); // append-only trail kept (D53)
    expect(await db.user.count({ where: { email: { not: null } } })).toBe(0); // anonymized stubs
    expect(await storage().list(`${C}/`)).toHaveLength(0);
    expect((await rootPrisma.academy.findUniqueOrThrow({ where: { id: C } })).status).toBe('DELETED');
    expect(await tenantDb(A).group.count()).toBe(aGroups);
  });
});

let _b: string | null = null;
function B_ID() {
  return (_b ??= 'cl00000000000000000000000');
}
