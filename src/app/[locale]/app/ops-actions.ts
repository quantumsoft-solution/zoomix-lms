'use server';
import { z } from 'zod';
import { defineAction } from '@/server/core/action';
import { env } from '@/server/env';
import { findDuplicates, placementGroups, prerequisiteStatus, register, registrationSchema, transferEnrollment, updateRequest } from '@/server/services/registration';
import { addFollowUp, decideDiscount, recordPayment, voidPayment } from '@/server/services/payments';
import { saveAttendance } from '@/server/services/attendance';
import { bookRoom, cancelSession, createMakeup, setSessionLinks } from '@/server/services/schedule';
import { optionalUrl } from '@/lib/validators/common';

const id = z.string().max(40);

const registerImpl = defineAction({ module: 'registration', action: 'create', input: registrationSchema }, (ctx, i) => register(ctx, i, { appUrl: env().APP_URL }));
const duplicatesImpl = defineAction(
  { module: 'registration', action: 'create', input: z.object({ phone: z.string().max(20).optional(), email: z.string().max(200).optional(), nationalId: z.string().max(14).optional() }) },
  (ctx, i) => findDuplicates(ctx, i),
);
const placementImpl = defineAction({ module: 'registration', action: 'create', input: z.object({ levelId: id, studentId: id.optional() }) }, async (ctx, i) => ({
  groups: (await placementGroups(ctx, i.levelId)).map((g) => ({
    id: g.id, code: g.code, deliveryMode: g.deliveryMode, capacity: g.capacity, seatsLeft: g.seatsLeft, waiting: g._count.waiting, startDate: g.startDate.toISOString(), status: g.status,
    schedulePattern: g.schedulePattern as { weekday: number; startTime: string; endTime: string }[],
    branchAr: g.branch.nameAr, branchEn: g.branch.nameEn, instructorAr: g.instructor?.instructorProfile?.nameAr ?? null, instructorEn: g.instructor?.instructorProfile?.nameEn ?? null,
  })),
  prerequisites: await prerequisiteStatus(ctx.db, i.studentId ?? null, i.levelId),
}));

const payImpl = defineAction(
  {
    module: 'payments',
    action: 'record',
    input: z.object({ feePlanId: id, amount: z.coerce.number().int().positive(), method: z.enum(['CASH', 'BANK_TRANSFER', 'WALLET', 'CARD_POS', 'OTHER']), reference: z.string().trim().max(80).optional(), installmentId: id.optional(), idempotencyKey: z.string().max(80) }),
  },
  (ctx, i) => recordPayment(ctx, i),
);
/** Voiding money is sensitive → step-up (docs/12 AC-7). */
const voidImpl = defineAction({ module: 'payments', action: 'update', stepUp: true, input: z.object({ paymentId: id, reason: z.string().trim().min(3).max(500) }) }, (ctx, i) => voidPayment(ctx, i));
const discountImpl = defineAction({ module: 'payments', action: 'approve', input: z.object({ feePlanId: id, approve: z.boolean(), comment: z.string().trim().max(500).optional() }) }, (ctx, i) => decideDiscount(ctx, i));
const followUpImpl = defineAction({ module: 'payments', action: 'update', input: z.object({ studentId: id, installmentId: id.optional(), note: z.string().trim().min(2).max(1000) }) }, async (ctx, i) => {
  await addFollowUp(ctx, i);
  return true;
});

const attendanceImpl = defineAction(
  {
    module: 'attendance',
    action: 'record',
    input: z.object({ sessionId: id, marks: z.array(z.object({ enrollmentId: id, status: z.enum(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED']), note: z.string().trim().max(300).optional() })).min(1).max(500), reason: z.string().trim().max(500).optional(), idempotencyKey: z.string().max(80) }),
  },
  (ctx, i) => saveAttendance(ctx, i),
);

const linksImpl = defineAction({ module: 'schedule', action: 'update', input: z.object({ sessionId: id, meetingUrl: optionalUrl.nullable(), recordingUrl: optionalUrl.nullable() }) }, (ctx, i) =>
  setSessionLinks(ctx, { sessionId: i.sessionId, meetingUrl: i.meetingUrl ?? null, recordingUrl: i.recordingUrl ?? null }),
);
const cancelImpl = defineAction({ module: 'schedule', action: 'update', input: z.object({ sessionId: id, reason: z.string().trim().min(3).max(500) }) }, (ctx, i) => cancelSession(ctx, i));
const makeupImpl = defineAction({ module: 'schedule', action: 'create', input: z.object({ sessionId: id, startAt: z.coerce.date(), endAt: z.coerce.date(), roomId: id.optional() }) }, (ctx, i) => createMakeup(ctx, i));
const bookImpl = defineAction(
  { module: 'schedule', action: 'book', input: z.object({ roomId: id, startAt: z.coerce.date(), endAt: z.coerce.date(), purpose: z.enum(['EVENT', 'OTHER', 'MAKEUP']), title: z.string().trim().min(2).max(120) }) },
  (ctx, i) => bookRoom(ctx, i),
);

const requestImpl = defineAction(
  { module: 'registration', action: 'update', input: z.object({ id, status: z.enum(['CONTACTED', 'PLACEMENT_SCHEDULED', 'ACCEPTED', 'REJECTED', 'CANCELLED']).optional(), note: z.string().trim().max(1000).optional() }) },
  async (ctx, i) => {
    await updateRequest(ctx, i);
    return true;
  },
);
const transferImpl = defineAction({ module: 'groups', action: 'assign', input: z.object({ enrollmentId: id, toGroupId: id, reason: z.string().trim().min(3).max(500) }) }, (ctx, i) => transferEnrollment(ctx, i));

// Next.js requires exported Server Actions to be declared async functions.
export async function registerAction(input: Parameters<typeof registerImpl>[0]) {
  return registerImpl(input);
}
export async function findDuplicatesAction(input: Parameters<typeof duplicatesImpl>[0]) {
  return duplicatesImpl(input);
}
export async function placementAction(input: Parameters<typeof placementImpl>[0]) {
  return placementImpl(input);
}
export async function recordPaymentAction(input: Parameters<typeof payImpl>[0]) {
  return payImpl(input);
}
export async function voidPaymentAction(input: Parameters<typeof voidImpl>[0]) {
  return voidImpl(input);
}
export async function decideDiscountAction(input: Parameters<typeof discountImpl>[0]) {
  return discountImpl(input);
}
export async function followUpAction(input: Parameters<typeof followUpImpl>[0]) {
  return followUpImpl(input);
}
export async function saveAttendanceAction(input: Parameters<typeof attendanceImpl>[0]) {
  return attendanceImpl(input);
}
export async function setLinksAction(input: Parameters<typeof linksImpl>[0]) {
  return linksImpl(input);
}
export async function cancelSessionAction(input: Parameters<typeof cancelImpl>[0]) {
  return cancelImpl(input);
}
export async function createMakeupAction(input: Parameters<typeof makeupImpl>[0]) {
  return makeupImpl(input);
}
export async function bookRoomAction(input: Parameters<typeof bookImpl>[0]) {
  return bookImpl(input);
}
export async function updateRequestAction(input: Parameters<typeof requestImpl>[0]) {
  return requestImpl(input);
}
export async function transferAction(input: Parameters<typeof transferImpl>[0]) {
  return transferImpl(input);
}
