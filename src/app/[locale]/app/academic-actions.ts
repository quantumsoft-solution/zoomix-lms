'use server';
import { z } from 'zod';
import { defineAction } from '@/server/core/action';
import { contentFileUrl, markViewed, reviewContent, saveContent, submitContent } from '@/server/services/content';
import { adminAmendGrade, decideBatch, submitBatch } from '@/server/services/grades';
import { gradeEssays, gradeSubmission, publishAssignment, publishExam, saveAnswer, saveAssignment, saveExam, startAttempt, submitAssignment, submitAttempt } from '@/server/services/assessments';
import { decideFinalProject, evaluateFinalProject, submitFinalProject } from '@/server/services/final-projects';
import { openDirectThread, openGroupThread, sendMessage } from '@/server/services/messaging';
import { optionalUrl } from '@/lib/validators/common';

const id = z.string().max(40);
const fileRef = z.object({ key: z.string().max(300), name: z.string().max(200), size: z.number().int().nonnegative(), mime: z.string().max(120) });
const files = z.array(fileRef).max(10).optional();
const reason = z.string().trim().max(1000).optional();

/* content */
const saveContentImpl = defineAction(
  {
    module: 'content',
    action: 'create',
    input: z.object({
      id: id.optional(),
      groupId: id,
      sessionPlanId: id.nullish(),
      type: z.enum(['FILE', 'SLIDES', 'VIDEO', 'LINK', 'RECORDING']),
      title: z.string().trim().min(2).max(160),
      description: z.string().trim().max(2000).optional(),
      url: optionalUrl.nullish(),
      file: fileRef.nullish(),
      releaseMode: z.enum(['ON_APPROVAL', 'AT_DATE', 'ON_SESSION']),
      releaseAt: z.coerce.date().nullish(),
    }),
  },
  (ctx, i) => saveContent(ctx, i),
);
const submitContentImpl = defineAction({ module: 'content', action: 'submit', input: z.object({ id }) }, async (ctx, i) => {
  await submitContent(ctx, i.id);
  return true;
});
const reviewContentImpl = defineAction({ module: 'content', action: 'approve', input: z.object({ id, approve: z.boolean(), comment: reason }) }, async (ctx, i) => {
  await reviewContent(ctx, i);
  return true;
});
const markViewedImpl = defineAction({ module: 'content', action: 'view', input: z.object({ id }) }, async (ctx, i) => {
  await markViewed(ctx, i.id);
  return true;
});
const contentUrlImpl = defineAction({ module: 'content', action: 'view', input: z.object({ id }) }, (ctx, i) => contentFileUrl(ctx, i.id));

/* assignments */
const saveAssignmentImpl = defineAction(
  {
    module: 'assessments',
    action: 'create',
    input: z.object({
      id: id.optional(),
      groupId: id,
      title: z.string().trim().min(2).max(160),
      instructions: z.string().trim().min(2).max(5000),
      dueAt: z.coerce.date(),
      maxScore: z.coerce.number().int().min(1).max(1000),
      allowLate: z.boolean(),
      latePenaltyPercent: z.coerce.number().int().min(0).max(100),
      gradeComponentKey: z.string().max(40),
      attachments: files,
    }),
  },
  (ctx, i) => saveAssignment(ctx, i),
);
const publishAssignmentImpl = defineAction({ module: 'assessments', action: 'update', input: z.object({ id }) }, async (ctx, i) => {
  await publishAssignment(ctx, i.id);
  return true;
});
const submitAssignmentImpl = defineAction(
  { module: 'assessments', action: 'submit', input: z.object({ assignmentId: id, text: z.string().max(10000).optional(), link: optionalUrl.optional(), files, idempotencyKey: z.string().max(80) }) },
  (ctx, i) => submitAssignment(ctx, i),
);
const gradeSubmissionImpl = defineAction({ module: 'assessments', action: 'grade', input: z.object({ submissionId: id, score: z.coerce.number().min(0).max(1000), feedback: z.string().trim().max(3000).optional() }) }, async (ctx, i) => {
  await gradeSubmission(ctx, i);
  return true;
});

/* exams */
const question = z.object({
  type: z.enum(['MCQ_SINGLE', 'MCQ_MULTI', 'TRUE_FALSE', 'SHORT', 'ESSAY']),
  text: z.string().trim().min(1).max(3000),
  options: z.array(z.object({ id: z.string().max(10), text: z.string().trim().min(1).max(500) })).max(10).optional(),
  correct: z.union([z.string().max(500), z.boolean(), z.array(z.string().max(500)).max(20), z.null()]).optional(),
  points: z.coerce.number().int().min(1).max(100),
});
const saveExamImpl = defineAction(
  {
    module: 'assessments',
    action: 'create',
    input: z.object({
      id: id.optional(),
      groupId: id,
      title: z.string().trim().min(2).max(160),
      instructions: z.string().trim().max(3000).optional(),
      opensAt: z.coerce.date(),
      closesAt: z.coerce.date(),
      durationMinutes: z.coerce.number().int().min(1).max(600),
      attempts: z.coerce.number().int().min(1).max(10),
      shuffle: z.boolean(),
      gradeComponentKey: z.string().max(40),
      questions: z.array(question).min(1).max(200),
    }),
  },
  (ctx, i) => saveExam(ctx, i),
);
const publishExamImpl = defineAction({ module: 'assessments', action: 'update', input: z.object({ id }) }, async (ctx, i) => {
  await publishExam(ctx, i.id);
  return true;
});
const startAttemptImpl = defineAction({ module: 'assessments', action: 'submit', input: z.object({ examId: id }) }, (ctx, i) => startAttempt(ctx, i.examId));
const saveAnswerImpl = defineAction(
  { module: 'assessments', action: 'submit', input: z.object({ attemptId: id, questionId: id, value: z.union([z.string().max(20000), z.boolean(), z.array(z.string().max(20)).max(20), z.null()]) }) },
  async (ctx, i) => {
    await saveAnswer(ctx, i);
    return true;
  },
);
const submitAttemptImpl = defineAction({ module: 'assessments', action: 'submit', input: z.object({ attemptId: id }) }, async (ctx, i) => {
  await submitAttempt(ctx, i.attemptId);
  return true;
});
const gradeEssaysImpl = defineAction(
  { module: 'assessments', action: 'grade', input: z.object({ attemptId: id, scores: z.array(z.object({ answerId: id, points: z.coerce.number().min(0), feedback: z.string().trim().max(2000).optional() })).min(1).max(100) }) },
  (ctx, i) => gradeEssays(ctx, i),
);

/* grades */
const submitBatchImpl = defineAction(
  { module: 'grades', action: 'submit', input: z.object({ groupId: id, sourceType: z.enum(['ASSIGNMENT', 'EXAM', 'MANUAL', 'FINAL_PROJECT']), sourceId: z.string().max(40), title: z.string().trim().min(1).max(160) }) },
  (ctx, i) => submitBatch(ctx, i),
);
const decideBatchImpl = defineAction({ module: 'grades', action: 'approve', input: z.object({ batchId: id, approve: z.boolean(), comment: reason }) }, async (ctx, i) => {
  await decideBatch(ctx, i);
  return true;
});
/** Editing an approved grade is sensitive → step-up (docs/12 AC-7). */
const amendGradeImpl = defineAction(
  { module: 'grades', action: 'update', stepUp: true, input: z.object({ entryId: id, scorePercent: z.coerce.number().min(0).max(100), version: z.coerce.number().int(), reason: z.string().trim().min(3).max(500) }) },
  async (ctx, i) => {
    await adminAmendGrade(ctx, i);
    return true;
  },
);

/* final projects */
const submitFpImpl = defineAction(
  { module: 'finalProjects', action: 'submit', input: z.object({ groupId: id, link: optionalUrl.optional(), notes: z.string().trim().max(3000).optional(), files, idempotencyKey: z.string().max(80) }) },
  (ctx, i) => submitFinalProject(ctx, i),
);
const evaluateFpImpl = defineAction(
  { module: 'finalProjects', action: 'grade', input: z.object({ submissionId: id, scores: z.record(z.string().max(40), z.coerce.number().min(0).max(1000)), comments: z.string().trim().max(3000).optional() }) },
  (ctx, i) => evaluateFinalProject(ctx, i),
);
const decideFpImpl = defineAction({ module: 'finalProjects', action: 'approve', input: z.object({ submissionId: id, approve: z.boolean(), comment: reason }) }, async (ctx, i) => {
  await decideFinalProject(ctx, i);
  return true;
});

/* messaging */
const openDirectImpl = defineAction({ module: 'communication', action: 'message', input: z.object({ instructorId: id }) }, (ctx, i) => openDirectThread(ctx, i.instructorId));
const openGroupImpl = defineAction({ module: 'communication', action: 'message', input: z.object({ groupId: id }) }, (ctx, i) => openGroupThread(ctx, i.groupId));
const sendImpl = defineAction({ module: 'communication', action: 'message', input: z.object({ threadId: id, body: z.string().trim().min(1).max(4000) }) }, (ctx, i) => sendMessage(ctx, i));

// Next.js requires exported Server Actions to be declared async functions.
export async function saveContentAction(input: Parameters<typeof saveContentImpl>[0]) {
  return saveContentImpl(input);
}
export async function submitContentAction(input: Parameters<typeof submitContentImpl>[0]) {
  return submitContentImpl(input);
}
export async function reviewContentAction(input: Parameters<typeof reviewContentImpl>[0]) {
  return reviewContentImpl(input);
}
export async function contentUrlAction(input: Parameters<typeof contentUrlImpl>[0]) {
  return contentUrlImpl(input);
}
export async function saveAssignmentAction(input: Parameters<typeof saveAssignmentImpl>[0]) {
  return saveAssignmentImpl(input);
}
export async function publishAssignmentAction(input: Parameters<typeof publishAssignmentImpl>[0]) {
  return publishAssignmentImpl(input);
}
export async function submitAssignmentAction(input: Parameters<typeof submitAssignmentImpl>[0]) {
  return submitAssignmentImpl(input);
}
export async function gradeSubmissionAction(input: Parameters<typeof gradeSubmissionImpl>[0]) {
  return gradeSubmissionImpl(input);
}
export async function saveExamAction(input: Parameters<typeof saveExamImpl>[0]) {
  return saveExamImpl(input);
}
export async function publishExamAction(input: Parameters<typeof publishExamImpl>[0]) {
  return publishExamImpl(input);
}
export async function startAttemptAction(input: Parameters<typeof startAttemptImpl>[0]) {
  return startAttemptImpl(input);
}
export async function saveAnswerAction(input: Parameters<typeof saveAnswerImpl>[0]) {
  return saveAnswerImpl(input);
}
export async function submitAttemptAction(input: Parameters<typeof submitAttemptImpl>[0]) {
  return submitAttemptImpl(input);
}
export async function gradeEssaysAction(input: Parameters<typeof gradeEssaysImpl>[0]) {
  return gradeEssaysImpl(input);
}
export async function submitBatchAction(input: Parameters<typeof submitBatchImpl>[0]) {
  return submitBatchImpl(input);
}
export async function decideBatchAction(input: Parameters<typeof decideBatchImpl>[0]) {
  return decideBatchImpl(input);
}
export async function amendGradeAction(input: Parameters<typeof amendGradeImpl>[0]) {
  return amendGradeImpl(input);
}
export async function submitFinalProjectAction(input: Parameters<typeof submitFpImpl>[0]) {
  return submitFpImpl(input);
}
export async function evaluateFinalProjectAction(input: Parameters<typeof evaluateFpImpl>[0]) {
  return evaluateFpImpl(input);
}
export async function decideFinalProjectAction(input: Parameters<typeof decideFpImpl>[0]) {
  return decideFpImpl(input);
}
export async function openDirectThreadAction(input: Parameters<typeof openDirectImpl>[0]) {
  return openDirectImpl(input);
}
export async function openGroupThreadAction(input: Parameters<typeof openGroupImpl>[0]) {
  return openGroupImpl(input);
}
export async function sendMessageAction(input: Parameters<typeof sendImpl>[0]) {
  return sendImpl(input);
}
export async function markViewedAction(input: Parameters<typeof markViewedImpl>[0]) {
  return markViewedImpl(input);
}
