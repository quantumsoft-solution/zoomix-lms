import { beforeAll, describe, expect, it } from 'vitest';
import { tenantDb, tenantTx } from '@/server/db/prisma';
import { contentFileUrl, listGroupContent, pendingContent, releaseOnSessionTx, reviewContent, saveContent, submitContent } from '@/server/services/content';
import { adminAmendGrade, decideBatch, gradebook, submitBatch, weightedTotal } from '@/server/services/grades';
import { autoScore, getAttempt, gradeSubmission, latePercent, myAssessments, normalizeAnswer, publishAssignment, publishExam, saveAnswer, saveAssignment, saveExam, startAttempt, submitAssignment, submitAttempt } from '@/server/services/assessments';
import { decideFinalProject, evaluateFinalProject, myFinalProjects, rubricPercent, submitFinalProject } from '@/server/services/final-projects';
import { myThreads, openDirectThread, openGroupThread, sendMessage, threadMessages } from '@/server/services/messaging';
import { createAcademy, createBranch, createUser } from '../helpers/factory';
import { ctxFor, rejectsWith } from '../helpers/ctx';

const SCHEME = [
  { key: 'assignments', nameAr: 'واجبات', nameEn: 'Assignments', type: 'ASSIGNMENTS', weight: 30 },
  { key: 'exams', nameAr: 'اختبارات', nameEn: 'Exams', type: 'EXAMS', weight: 30 },
  { key: 'finalProject', nameAr: 'مشروع', nameEn: 'Final project', type: 'FINAL_PROJECT', weight: 30 },
  { key: 'attendance', nameAr: 'حضور', nameEn: 'Attendance', type: 'ATTENDANCE', weight: 10 },
] as const;

let A: string, B: string, nc: string, group: string, otherGroup: string, plan1: string, plan2: string, crit1: string, crit2: string;
let karim: string, sara: string, head: string, admin: string, rec: string, s1: string, s2: string, outsider: string, foreignStudent: string;

beforeAll(async () => {
  A = (await createAcademy()).id;
  B = (await createAcademy()).id;
  await createBranch(B, 'XB');
  foreignStudent = (await createUser(B, 'STUDENT')).id;
  nc = (await createBranch(A, 'NC')).id;
  karim = (await createUser(A, 'INSTRUCTOR')).id;
  sara = (await createUser(A, 'INSTRUCTOR')).id;
  head = (await createUser(A, 'HEAD_INSTRUCTOR', { supervisesAll: true })).id;
  admin = (await createUser(A, 'ADMIN')).id;
  rec = (await createUser(A, 'RECEPTIONIST', { branchId: nc })).id;
  s1 = (await createUser(A, 'STUDENT', { branchId: nc })).id;
  s2 = (await createUser(A, 'STUDENT', { branchId: nc })).id;
  outsider = (await createUser(A, 'STUDENT', { branchId: nc })).id;
  await tenantTx(A, async (tx) => {
    const p = await tx.program.create({ data: { code: 'GD', slug: 'gd', nameAr: 'x', nameEn: 'x' } });
    const l = await tx.level.create({ data: { programId: p.id, order: 1, nameAr: 'x', nameEn: 'x', durationWeeks: 6, sessionsCount: 2, defaultCapacity: 10, price: 1, gradeScheme: SCHEME as never, minFinalGradePercent: 60 } });
    plan1 = (await tx.sessionPlan.create({ data: { levelId: l.id, order: 1, titleAr: 'ج1', titleEn: 'S1' } })).id;
    plan2 = (await tx.sessionPlan.create({ data: { levelId: l.id, order: 2, titleAr: 'ج2', titleEn: 'S2' } })).id;
    const r = await tx.rubric.create({ data: { name: 'R', criteria: { create: [{ nameAr: 'فكرة', nameEn: 'Idea', maxScore: 10, weight: 40, order: 1 }, { nameAr: 'تنفيذ', nameEn: 'Execution', maxScore: 20, weight: 60, order: 2 }] } }, include: { criteria: { orderBy: { order: 'asc' } } } });
    [crit1, crit2] = r.criteria.map((c) => c.id);
    await tx.finalProjectBrief.create({ data: { levelId: l.id, titleAr: 'مشروع', titleEn: 'Project', description: 'Brief', rubricId: r.id } });
    group = (await tx.group.create({ data: { code: 'G-GD1-NC-31', levelId: l.id, branchId: nc, deliveryMode: 'IN_PERSON', capacity: 10, instructorId: karim, startDate: new Date(), schedulePattern: [], gradeSchemeSnapshot: SCHEME as never, status: 'RUNNING' } })).id;
    otherGroup = (await tx.group.create({ data: { code: 'G-GD1-NC-32', levelId: l.id, branchId: nc, deliveryMode: 'IN_PERSON', capacity: 10, instructorId: sara, startDate: new Date(), schedulePattern: [], gradeSchemeSnapshot: SCHEME as never, status: 'RUNNING' } })).id;
    await tx.session.create({ data: { groupId: group, index: 2, sessionPlanId: plan2, date: new Date(), startAt: new Date(Date.now() + 7 * 864e5), endAt: new Date(Date.now() + 7 * 864e5 + 72e5), instructorId: karim } });
    for (const u of [s1, s2]) {
      const sp = await tx.studentProfile.findFirstOrThrow({ where: { userId: u } });
      await tx.enrollment.create({ data: { studentId: sp.id, groupId: group } });
    }
    const op = await tx.studentProfile.findFirstOrThrow({ where: { userId: outsider } });
    await tx.enrollment.create({ data: { studentId: op.id, groupId: otherGroup } });
  });
});

describe('pure helpers', () => {
  it('weighted total re-scales missing components', () => {
    expect(weightedTotal(SCHEME as never, { assignments: [80, 100], exams: [70] }).total).toBe(80); // (90*30+70*30)/60
    expect(weightedTotal(SCHEME as never, {}).total).toBeNull();
  });
  it('Arabic-aware short answer normalisation & auto-score', () => {
    expect(normalizeAnswer(' الألوانُ  الأساسيّة ')).toBe(normalizeAnswer('الالوان الاساسيه'));
    expect(normalizeAnswer('Adobe  Photoshop!')).toBe('adobe photoshop');
    expect(autoScore({ id: 'q', type: 'MCQ_MULTI', points: 4, correct: ['a', 'c'] }, ['c', 'a'])).toBe(4);
    expect(autoScore({ id: 'q', type: 'MCQ_MULTI', points: 4, correct: ['a', 'c'] }, ['a'])).toBe(0);
    expect(autoScore({ id: 'q', type: 'SHORT', points: 2, correct: ['مستوى'] }, 'مستوي')).toBe(2);
    expect(autoScore({ id: 'q', type: 'ESSAY', points: 5, correct: null }, 'text')).toBeNull();
    expect(latePercent(80, true, 10)).toBe(72);
  });
  it('rubric percent = Σ(score/max × weight)/Σweight', () => {
    expect(rubricPercent([{ id: 'a', maxScore: 10, weight: 40 }, { id: 'b', maxScore: 20, weight: 60 }], { a: 5, b: 20 })).toBe(80);
    expect(() => rubricPercent([{ id: 'a', maxScore: 10, weight: 1 }], { a: 11 })).toThrow();
  });
});

describe('M8 content — maker/checker', () => {
  let item: string;
  it('instructor uploads a draft; students do not see it; file URL → 404', async () => {
    item = (await saveContent(await ctxFor(A, karim), { groupId: group, sessionPlanId: plan1, type: 'FILE', title: 'Slides 1', file: { key: `${A}/content/x.pdf`, name: 'x.pdf', size: 10, mime: 'application/pdf' }, releaseMode: 'ON_APPROVAL' })).id;
    expect(await listGroupContent(await ctxFor(A, s1), group)).toHaveLength(0);
    await rejectsWith(contentFileUrl(await ctxFor(A, s1), item), 'NotFoundError');
  });
  it('foreign-tenant file keys are refused', async () => {
    await expect(saveContent(await ctxFor(A, karim), { groupId: group, type: 'FILE', title: 'x', file: { key: `${B}/content/x.pdf`, name: 'x', size: 1, mime: 'application/pdf' }, releaseMode: 'ON_APPROVAL' })).rejects.toThrow();
  });
  it('instructor cannot upload into another instructor\'s group', async () => {
    await rejectsWith(saveContent(await ctxFor(A, karim), { groupId: otherGroup, type: 'LINK', title: 'x', url: 'https://x.test', releaseMode: 'ON_APPROVAL' }), 'NotFoundError');
  });
  it('submit → pending; head rejects with comment (no comment → error); student still blind', async () => {
    await submitContent(await ctxFor(A, karim), item);
    expect((await pendingContent(await ctxFor(A, head))).map((c) => c.id)).toContain(item);
    await rejectsWith(reviewContent(await ctxFor(A, head), { id: item, approve: false }), 'DomainError', 'reasonRequired');
    await reviewContent(await ctxFor(A, head), { id: item, approve: false, comment: 'Fix slide 3' });
    expect(await listGroupContent(await ctxFor(A, s1), group)).toHaveLength(0);
  });
  it('resubmit → approve → visible to enrolled student only, view counted', async () => {
    await submitContent(await ctxFor(A, karim), item);
    await reviewContent(await ctxFor(A, head), { id: item, approve: true });
    expect((await listGroupContent(await ctxFor(A, s1), group)).map((c) => c.id)).toEqual([item]);
    expect(await listGroupContent(await ctxFor(A, outsider), group)).toHaveLength(0);
    expect(await contentFileUrl(await ctxFor(A, s1), item)).toContain('/');
    expect(await tenantDb(A).contentView.count({ where: { contentItemId: item } })).toBe(1);
  });
  it('ON_SESSION content waits for the session, then opens when HELD', async () => {
    const c = (await saveContent(await ctxFor(A, karim), { groupId: group, sessionPlanId: plan2, type: 'LINK', title: 'Rec 2', url: 'https://x.test/2', releaseMode: 'ON_SESSION' })).id;
    await submitContent(await ctxFor(A, karim), c);
    await reviewContent(await ctxFor(A, head), { id: c, approve: true });
    expect((await listGroupContent(await ctxFor(A, s1), group)).map((x) => x.id)).not.toContain(c);
    await tenantTx(A, (tx) => releaseOnSessionTx(tx, group, plan2));
    expect((await listGroupContent(await ctxFor(A, s1), group)).map((x) => x.id)).toContain(c);
  });
  it('receptionist has zero access to content', async () => {
    await rejectsWith(listGroupContent(await ctxFor(A, rec), group), 'NotFoundError');
  });
});

describe('M9/M11 assessments & grades — approval gate', () => {
  let asg: string, exam: string;
  it('assignment: submit → grade → draft entry hidden from student until head approves', async () => {
    const k = await ctxFor(A, karim);
    asg = (await saveAssignment(k, { groupId: group, title: 'Poster', instructions: 'Do it', dueAt: new Date(Date.now() + 864e5), maxScore: 10, allowLate: false, latePenaltyPercent: 0, gradeComponentKey: 'assignments' })).id;
    await rejectsWith(submitAssignment(await ctxFor(A, s1), { assignmentId: asg, text: 'early' }), 'NotFoundError'); // still DRAFT
    await publishAssignment(k, asg);
    const { submissionId } = await submitAssignment(await ctxFor(A, s1), { assignmentId: asg, text: 'my poster', idempotencyKey: 'asg-sub-000001' });
    await submitAssignment(await ctxFor(A, s1), { assignmentId: asg, text: 'my poster', idempotencyKey: 'asg-sub-000001' });
    await rejectsWith(submitAssignment(await ctxFor(A, outsider), { assignmentId: asg, text: 'x' }), 'NotFoundError');
    await rejectsWith(submitAssignment(await ctxFor(A, s1), { assignmentId: asg, files: [{ key: `${B}/submissions/x.pdf`, name: 'x', size: 1, mime: 'application/pdf' }] }), 'ForbiddenError');
    await gradeSubmission(k, { submissionId, score: 8, feedback: 'Good' });
    const mine = await myAssessments(await ctxFor(A, s1));
    expect(mine.assignments.find((a) => a.id === asg)?.approvedPercent).toBeNull();
    expect(mine.assignments.find((a) => a.id === asg)?.feedback).toBeNull();
    const gb = await gradebook(await ctxFor(A, s1), group);
    expect(gb.rows).toHaveLength(1); // own row only
    expect(Object.keys(gb.rows[0].cells)).toHaveLength(0);
  });
  it('exam: correct answers never reach the student; auto-scored; time-boxed', async () => {
    const k = await ctxFor(A, karim);
    exam = (await saveExam(k, {
      groupId: group, title: 'Quiz 1', opensAt: new Date(Date.now() - 6e4), closesAt: new Date(Date.now() + 36e5), durationMinutes: 20, attempts: 1, shuffle: true, gradeComponentKey: 'exams',
      questions: [
        { type: 'MCQ_SINGLE', text: 'Q1', options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], correct: 'b', points: 5 },
        { type: 'SHORT', text: 'Q2', correct: ['فوتوشوب'], points: 5 },
      ],
    })).id;
    await publishExam(k, exam);
    const st = await ctxFor(A, s1);
    const { attemptId } = await startAttempt(st, exam);
    const view = await getAttempt(st, attemptId);
    expect(JSON.stringify(view)).not.toContain('correct');
    expect(JSON.stringify(view)).not.toContain('فوتوشوب');
    const [q1, q2] = [...view.questions].sort((x, y) => x.text.localeCompare(y.text));
    await saveAnswer(st, { attemptId, questionId: q1.id, value: 'b' });
    await saveAnswer(st, { attemptId, questionId: q2.id, value: 'فوتوشوب ' });
    await rejectsWith(getAttempt(await ctxFor(A, s2), attemptId), 'NotFoundError');
    await submitAttempt(st, attemptId);
    await rejectsWith(startAttempt(st, exam), 'DomainError', 'noAttemptsLeft');
    const e = await tenantDb(A).gradeEntry.findFirstOrThrow({ where: { sourceId: exam } });
    expect(e).toMatchObject({ scorePercent: 100, status: 'DRAFT' });
  });
  it('instructor submits batch; self-approval impossible; head returns then approves; student sees it', async () => {
    const k = await ctxFor(A, karim);
    const { batchId } = await submitBatch(k, { groupId: group, sourceType: 'ASSIGNMENT', sourceId: asg, title: 'Poster' });
    await rejectsWith(decideBatch(k, { batchId, approve: true }), 'ForbiddenError'); // instructor lacks the approve grant
    await decideBatch(await ctxFor(A, head), { batchId, approve: false, comment: 'Check student 2' });
    const again = await submitBatch(k, { groupId: group, sourceType: 'ASSIGNMENT', sourceId: asg, title: 'Poster' });
    await decideBatch(await ctxFor(A, head), { batchId: again.batchId, approve: true });
    const mine = await myAssessments(await ctxFor(A, s1));
    expect(mine.assignments.find((a) => a.id === asg)).toMatchObject({ approvedPercent: 80, feedback: 'Good' });
    expect(mine.exams.find((x) => x.id === exam)?.approvedPercent).toBeNull(); // exam still not approved
    const gb = await gradebook(await ctxFor(A, s1), group);
    expect(gb.rows[0].cells[`ASSIGNMENT:${asg}`]).toMatchObject({ status: 'APPROVED', score: 80 });
    expect(gb.rows[0].cells[`EXAM:${exam}`]).toBeUndefined();
  });
  it('head cannot approve a batch they entered themselves', async () => {
    const h = await ctxFor(A, head);
    const sp = await tenantDb(A).studentProfile.findFirstOrThrow({ where: { userId: s2 } });
    const g = await tenantDb(A).gradeEntry.create({ data: { groupId: group, studentId: sp.id, componentKey: 'assignments', sourceType: 'MANUAL', sourceId: 'm1', scorePercent: 50, enteredById: head } });
    const b = await tenantDb(A).gradeBatch.create({ data: { groupId: group, componentKey: 'assignments', sourceType: 'MANUAL', sourceId: 'm1', title: 'm', submittedById: head } });
    await tenantDb(A).gradeEntry.update({ where: { id: g.id }, data: { batchId: b.id, status: 'SUBMITTED' } });
    await rejectsWith(decideBatch(h, { batchId: b.id, approve: true }), 'ForbiddenError');
  });
  it('admin amend after approval requires reason, keeps APPROVED, marks amended, is audited', async () => {
    const e = await tenantDb(A).gradeEntry.findFirstOrThrow({ where: { sourceId: asg, status: 'APPROVED' } });
    await rejectsWith(adminAmendGrade(await ctxFor(A, admin), { entryId: e.id, scorePercent: 90, version: e.version, reason: '' }), 'DomainError', 'reasonRequired');
    await rejectsWith(adminAmendGrade(await ctxFor(A, head), { entryId: e.id, scorePercent: 90, version: e.version, reason: 'typo fix' }), 'ForbiddenError');
    await adminAmendGrade(await ctxFor(A, admin), { entryId: e.id, scorePercent: 90, version: e.version, reason: 'typo fix' });
    expect(await tenantDb(A).gradeEntry.findFirstOrThrow({ where: { id: e.id } })).toMatchObject({ status: 'APPROVED', amended: true, scorePercent: 90 });
    expect(await tenantDb(A).auditLog.count({ where: { action: 'grades.amend', entityId: e.id } })).toBe(1);
  });
  it('receptionist cannot read grades or assessments', async () => {
    await rejectsWith(gradebook(await ctxFor(A, rec), group), 'NotFoundError');
    await rejectsWith(myAssessments(await ctxFor(A, rec)), 'NotFoundError');
  });
});

describe('M10 final projects', () => {
  let sub: string;
  it('student submits (versioned); result hidden until head approves', async () => {
    const st = await ctxFor(A, s1);
    sub = (await submitFinalProject(st, { groupId: group, link: 'https://behance.test/p1' })).id;
    expect((await submitFinalProject(st, { groupId: group, link: 'https://behance.test/p2' })).version).toBe(2);
    await rejectsWith(submitFinalProject(await ctxFor(A, outsider), { groupId: group, link: 'https://x.test' }), 'NotFoundError');
    await rejectsWith(evaluateFinalProject(await ctxFor(A, sara), { submissionId: sub, scores: { [crit1]: 5, [crit2]: 20 } }), 'NotFoundError');
    expect(await evaluateFinalProject(await ctxFor(A, karim), { submissionId: sub, scores: { [crit1]: 5, [crit2]: 20 } })).toEqual({ totalPercent: 80, passed: true });
    await rejectsWith(submitFinalProject(st, { groupId: group, link: 'https://x.test/3' }), 'DomainError'); // locked while evaluated
    const mine = (await myFinalProjects(st)).find((x) => x.groupId === group);
    expect(mine?.result).toBeNull();
  });
  it('head returns (comment required) → student resubmits → re-evaluated → approved writes an APPROVED grade', async () => {
    const h = await ctxFor(A, head);
    await rejectsWith(decideFinalProject(h, { submissionId: sub, approve: false }), 'DomainError', 'reasonRequired');
    await decideFinalProject(h, { submissionId: sub, approve: false, comment: 'Add mockups' });
    expect((await myFinalProjects(await ctxFor(A, s1))).find((x) => x.groupId === group)?.returnedComment).toBe('Add mockups');
    await submitFinalProject(await ctxFor(A, s1), { groupId: group, link: 'https://behance.test/p3' });
    await evaluateFinalProject(await ctxFor(A, karim), { submissionId: sub, scores: { [crit1]: 10, [crit2]: 15 } });
    await decideFinalProject(h, { submissionId: sub, approve: true });
    const mine = (await myFinalProjects(await ctxFor(A, s1))).find((x) => x.groupId === group);
    expect(mine?.result).toMatchObject({ totalPercent: 85, passed: true });
    const gb = await gradebook(await ctxFor(A, s1), group);
    expect(gb.rows[0].cells['FINAL_PROJECT:final']).toMatchObject({ status: 'APPROVED', score: 85 });
  });
});

describe('M14 messaging', () => {
  it('student may open a thread only with their own current instructor', async () => {
    const st = await ctxFor(A, s1);
    await rejectsWith(openDirectThread(st, sara), 'NotFoundError');
    const { threadId } = await openDirectThread(st, karim);
    expect((await openDirectThread(st, karim)).threadId).toBe(threadId);
    await sendMessage(st, { threadId, body: 'Hello coach' });
    const k = await ctxFor(A, karim);
    expect((await myThreads(k)).find((t) => t.id === threadId)?.unread).toBe(true);
    expect((await threadMessages(k, threadId)).messages.map((m) => m.body)).toEqual(['Hello coach']);
    await rejectsWith(threadMessages(await ctxFor(A, s2), threadId), 'NotFoundError');
    await rejectsWith(threadMessages(await ctxFor(B, foreignStudent), threadId), 'NotFoundError');
  });
  it('group thread: instructor of the group only; students reply when allowed', async () => {
    await rejectsWith(openGroupThread(await ctxFor(A, sara), group), 'NotFoundError');
    const { threadId } = await openGroupThread(await ctxFor(A, karim), group);
    await sendMessage(await ctxFor(A, s2), { threadId, body: 'Thanks' });
    await tenantDb(A).messageThread.update({ where: { id: threadId }, data: { studentsCanReply: false } });
    await rejectsWith(sendMessage(await ctxFor(A, s2), { threadId, body: 'again' }), 'ForbiddenError');
    await rejectsWith(sendMessage(await ctxFor(A, outsider), { threadId, body: 'hi' }), 'NotFoundError');
  });
});
