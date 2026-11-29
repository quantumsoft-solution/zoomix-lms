'use server';
import { z } from 'zod';
import { defineAction } from '@/server/core/action';
import { ForbiddenError } from '@/server/auth/permissions';
import { audit } from '@/server/audit/audit';
import { decideCertificate, handOver, nominate, refreshEligibility, revokeCertificate } from '@/server/services/certificates';
import { calculateCycle, createCycle, publishCycle, saveDefinition, saveHeadReview } from '@/server/services/kpis';
import { INDICATORS } from '@/server/services/kpi-calc';
import { createRound, saveTemplate, submitSurvey } from '@/server/services/surveys';
import { createAnnouncement } from '@/server/services/announcements';
import { startReportExport, type ReportKey } from '@/server/services/reports';
import { startTenantExport } from '@/server/platform/tenant-data';

const id = z.string().max(40);
const REPORT_KEYS = ['attendance', 'academic', 'revenue', 'overdue', 'dailyCash', 'occupancy', 'branches', 'kpis', 'funnel', 'certificates', 'studentProgress'] as const;
const filters = z.object({ branchId: id.optional(), programId: id.optional(), levelId: id.optional(), groupId: id.optional(), instructorId: id.optional(), cycleId: id.optional(), from: z.coerce.date().optional(), to: z.coerce.date().optional() });

/* certificates */
const refreshImpl = defineAction({ module: 'certificates', action: 'nominate', input: z.object({ groupId: id.optional() }) }, (ctx, i) => refreshEligibility(ctx, i.groupId));
const nominateImpl = defineAction({ module: 'certificates', action: 'nominate', input: z.object({ ids: z.array(id).min(1).max(200) }) }, (ctx, i) => nominate(ctx, i.ids));
const decideImpl = defineAction({ module: 'certificates', action: 'approve', input: z.object({ id, approve: z.boolean(), reason: z.string().trim().max(500).optional() }) }, (ctx, i) => decideCertificate(ctx, i));
const handOverImpl = defineAction({ module: 'certificates', action: 'update', input: z.object({ id, toName: z.string().trim().min(2).max(120) }) }, async (ctx, i) => {
  await handOver(ctx, i);
  return true;
});
/** Revoking a certificate is sensitive → step-up (docs/12 AC-7). */
const revokeImpl = defineAction({ module: 'certificates', action: 'update', stepUp: true, input: z.object({ id, reason: z.string().trim().min(3).max(500) }) }, async (ctx, i) => {
  await revokeCertificate(ctx, i);
  return true;
});

/* KPIs */
const defImpl = defineAction(
  { module: 'kpis', action: 'update', input: z.object({ cycleType: z.enum(['MONTHLY', 'QUARTERLY', 'TERM']), indicators: z.array(z.object({ key: z.enum(INDICATORS), weight: z.coerce.number().int().min(0).max(100), params: z.record(z.string().max(30), z.number()).optional() })).min(1).max(8) }) },
  (ctx, i) => saveDefinition(ctx, i),
);
const cycleImpl = defineAction({ module: 'kpis', action: 'create', input: z.object({ name: z.string().trim().min(2).max(80), startDate: z.coerce.date(), endDate: z.coerce.date() }) }, (ctx, i) => createCycle(ctx, i));
const calcImpl = defineAction({ module: 'kpis', action: 'update', input: z.object({ cycleId: id }) }, (ctx, i) => calculateCycle(ctx, i.cycleId));
const part = z.coerce.number().min(0).max(25);
const reviewImpl = defineAction({ module: 'kpis', action: 'update', input: z.object({ resultId: id, parts: z.object({ preparation: part, delivery: part, engagement: part, management: part }), notes: z.string().trim().max(2000).optional() }) }, async (ctx, i) => {
  await saveHeadReview(ctx, i);
  return true;
});
const publishImpl = defineAction({ module: 'kpis', action: 'approve', input: z.object({ cycleId: id }) }, async (ctx, i) => {
  await publishCycle(ctx, i.cycleId);
  return true;
});

/* surveys */
const templateImpl = defineAction(
  { module: 'surveys', action: 'create', input: z.object({ id: id.optional(), title: z.string().trim().min(2).max(120), isActive: z.boolean(), questions: z.array(z.object({ id: z.string().max(12), type: z.enum(['RATING', 'COMMENT']), textAr: z.string().trim().min(2).max(300), textEn: z.string().trim().min(2).max(300) })).min(1).max(15) }) },
  (ctx, i) => saveTemplate(ctx, i),
);
const roundImpl = defineAction({ module: 'surveys', action: 'create', input: z.object({ templateId: id, groupId: id, opensAt: z.coerce.date(), closesAt: z.coerce.date() }) }, (ctx, i) => createRound(ctx, i));
const answerImpl = defineAction({ module: 'surveys', action: 'submit', input: z.object({ roundId: id, answers: z.record(z.string().max(12), z.union([z.number().int().min(1).max(5), z.string().max(1000)])) }) }, async (ctx, i) => {
  await submitSurvey(ctx, i);
  return true;
});

/* announcements */
const role = z.enum(['ADMIN', 'MANAGER', 'HEAD_INSTRUCTOR', 'INSTRUCTOR', 'RECEPTIONIST', 'STUDENT']);
const announceImpl = defineAction(
  {
    module: 'communication',
    action: 'create',
    input: z.object({ title: z.string().trim().min(2).max(160), body: z.string().trim().min(2).max(5000), pinned: z.boolean().optional(), publishAt: z.coerce.date().optional(), audience: z.object({ roles: z.array(role).max(6).optional(), branchIds: z.array(id).max(50).optional(), groupIds: z.array(id).max(100).optional(), programIds: z.array(id).max(50).optional() }) }),
  },
  (ctx, i) => createAnnouncement(ctx, i),
);

/* exports (step-up, docs/12 AC-7) */
const reportExportImpl = defineAction({ module: 'reports', action: 'export', stepUp: true, input: z.object({ key: z.enum(REPORT_KEYS), filters }) }, (ctx, i) => startReportExport(ctx, i.key as ReportKey, i.filters));
const tenantExportImpl = defineAction({ module: 'settings', action: 'update', stepUp: true, input: z.object({}) }, async (ctx) => {
  if (ctx.user.role !== 'ADMIN' || ctx.user.impersonatorId) throw new ForbiddenError();
  const job = await startTenantExport(ctx.academyId, ctx.user.id);
  await audit(ctx.db, { actor: ctx.user, module: 'settings', action: 'tenant.export', entityType: 'BackgroundJob', entityId: job.id, meta: ctx.meta });
  return { jobId: job.id };
});

// Next.js requires exported Server Actions to be declared async functions.
export async function refreshEligibilityAction(input: Parameters<typeof refreshImpl>[0]) {
  return refreshImpl(input);
}
export async function nominateAction(input: Parameters<typeof nominateImpl>[0]) {
  return nominateImpl(input);
}
export async function decideCertificateAction(input: Parameters<typeof decideImpl>[0]) {
  return decideImpl(input);
}
export async function handOverAction(input: Parameters<typeof handOverImpl>[0]) {
  return handOverImpl(input);
}
export async function revokeCertificateAction(input: Parameters<typeof revokeImpl>[0]) {
  return revokeImpl(input);
}
export async function saveKpiDefinitionAction(input: Parameters<typeof defImpl>[0]) {
  return defImpl(input);
}
export async function createKpiCycleAction(input: Parameters<typeof cycleImpl>[0]) {
  return cycleImpl(input);
}
export async function calculateKpiCycleAction(input: Parameters<typeof calcImpl>[0]) {
  return calcImpl(input);
}
export async function saveHeadReviewAction(input: Parameters<typeof reviewImpl>[0]) {
  return reviewImpl(input);
}
export async function publishKpiCycleAction(input: Parameters<typeof publishImpl>[0]) {
  return publishImpl(input);
}
export async function saveSurveyTemplateAction(input: Parameters<typeof templateImpl>[0]) {
  return templateImpl(input);
}
export async function createSurveyRoundAction(input: Parameters<typeof roundImpl>[0]) {
  return roundImpl(input);
}
export async function submitSurveyAction(input: Parameters<typeof answerImpl>[0]) {
  return answerImpl(input);
}
export async function createAnnouncementAction(input: Parameters<typeof announceImpl>[0]) {
  return announceImpl(input);
}
export async function exportReportAction(input: Parameters<typeof reportExportImpl>[0]) {
  return reportExportImpl(input);
}
export async function exportAcademyDataAction(input: Parameters<typeof tenantExportImpl>[0]) {
  return tenantExportImpl(input);
}
