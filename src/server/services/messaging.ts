/**
 * M14 Messaging. OWNS: MessageThread, ThreadParticipant, Message.
 * Direct threads: student ↔ an instructor of a group the student is CURRENTLY enrolled in (docs/02 note).
 * Group threads: instructor → own group; students may reply if enabled.
 */
import type { Tx } from '../db/prisma';
import type { UserCtx } from '../ctx';
import { assertCan, ForbiddenError, NotFoundError } from '../auth/permissions';
import { DomainError } from '../core/errors';
import { notify } from './notifications';

export const OWNS = ['messageThread', 'threadParticipant', 'message'] as const;

/** Instructors a student may message (active enrollments only). */
export async function messageableInstructors(ctx: UserCtx) {
  if (!ctx.user.studentId) return [];
  const rows = await ctx.db.enrollment.findMany({ where: { studentId: ctx.user.studentId, status: 'ACTIVE' }, include: { group: { include: { instructor: { include: { instructorProfile: true } } } } }, take: 20 });
  return rows.filter((r) => r.group.instructor).map((r) => ({ userId: r.group.instructorId!, groupId: r.groupId, groupCode: r.group.code, nameAr: r.group.instructor!.instructorProfile?.nameAr ?? '', nameEn: r.group.instructor!.instructorProfile?.nameEn ?? '' }));
}

/** Student → own instructor: find or create the direct thread. */
export async function openDirectThread(ctx: UserCtx, instructorId: string) {
  assertCan(ctx.user, 'communication', 'message');
  if (ctx.user.role === 'STUDENT') {
    const allowed = await messageableInstructors(ctx);
    if (!allowed.some((a) => a.userId === instructorId)) throw new NotFoundError();
  } else throw new ForbiddenError();
  return ctx.tx(async (tx) => {
    const existing = await tx.messageThread.findFirst({ where: { type: 'DIRECT', AND: [{ participants: { some: { userId: ctx.user.id } } }, { participants: { some: { userId: instructorId } } }] } });
    if (existing) return { threadId: existing.id };
    const t = await tx.messageThread.create({ data: { type: 'DIRECT', participants: { create: [{ userId: ctx.user.id }, { userId: instructorId }] } } });
    return { threadId: t.id };
  });
}

/** Instructor → group thread (one per group). */
export async function openGroupThread(ctx: UserCtx, groupId: string) {
  assertCan(ctx.user, 'communication', 'message');
  if (ctx.user.role !== 'INSTRUCTOR') throw new ForbiddenError();
  return ctx.tx(async (tx) => {
    const g = await tx.group.findFirst({ where: { id: groupId, instructorId: ctx.user.id } });
    if (!g) throw new NotFoundError();
    const existing = await tx.messageThread.findFirst({ where: { type: 'GROUP', groupId } });
    if (existing) return { threadId: existing.id };
    const students = await tx.enrollment.findMany({ where: { groupId, status: 'ACTIVE' }, select: { student: { select: { userId: true } } }, take: 500 });
    const t = await tx.messageThread.create({ data: { type: 'GROUP', groupId, participants: { create: [{ userId: ctx.user.id }, ...students.map((s) => ({ userId: s.student.userId }))] } } });
    return { threadId: t.id };
  });
}

export async function myThreads(ctx: UserCtx) {
  assertCan(ctx.user, 'communication', 'view');
  const threads = await ctx.db.messageThread.findMany({
    where: { participants: { some: { userId: ctx.user.id } } },
    include: {
      group: { select: { code: true } },
      participants: { include: { thread: false } },
      messages: { orderBy: { sentAt: 'desc' }, take: 1 },
    },
    orderBy: { updatedAt: 'desc' },
    take: 50,
  });
  const others = [...new Set(threads.flatMap((t) => t.participants.map((p) => p.userId)).filter((id) => id !== ctx.user.id))];
  const users = await ctx.db.user.findMany({ where: { id: { in: others } }, include: { instructorProfile: true, studentProfile: true, staffProfile: true }, take: 500 });
  const nameOf = (id: string) => {
    const u = users.find((x) => x.id === id);
    const p = u?.instructorProfile ?? u?.studentProfile ?? u?.staffProfile;
    return { ar: p?.nameAr ?? '', en: p?.nameEn ?? '' };
  };
  return threads.map((t) => {
    const me = t.participants.find((p) => p.userId === ctx.user.id);
    const last = t.messages[0];
    return {
      id: t.id,
      type: t.type,
      title: t.type === 'GROUP' ? { ar: t.group?.code ?? '', en: t.group?.code ?? '' } : nameOf(t.participants.find((p) => p.userId !== ctx.user.id)?.userId ?? ''),
      last: last ? { body: last.body.slice(0, 120), sentAt: last.sentAt } : null,
      unread: Boolean(last && last.senderId !== ctx.user.id && (!me?.lastReadAt || me.lastReadAt < last.sentAt)),
    };
  });
}

export async function threadMessages(ctx: UserCtx, threadId: string) {
  assertCan(ctx.user, 'communication', 'view');
  const t = await ctx.db.messageThread.findFirst({ where: { id: threadId, participants: { some: { userId: ctx.user.id } } }, include: { messages: { orderBy: { sentAt: 'asc' }, take: 300 } } });
  if (!t) throw new NotFoundError();
  await ctx.db.threadParticipant.updateMany({ where: { threadId, userId: ctx.user.id }, data: { lastReadAt: new Date() } });
  return t;
}

export async function sendMessage(ctx: UserCtx, input: { threadId: string; body: string }) {
  assertCan(ctx.user, 'communication', 'message');
  const body = input.body.trim();
  if (!body || body.length > 4000) throw new DomainError('validation');
  return ctx.tx(async (tx) => {
    const t = await tx.messageThread.findFirst({ where: { id: input.threadId, participants: { some: { userId: ctx.user.id } } }, include: { participants: true } });
    if (!t) throw new NotFoundError();
    if (t.type === 'GROUP' && ctx.user.role === 'STUDENT' && !t.studentsCanReply) throw new ForbiddenError();
    // a student may only keep messaging an instructor they're still enrolled with
    if (t.type === 'DIRECT' && ctx.user.role === 'STUDENT') {
      const other = t.participants.find((p) => p.userId !== ctx.user.id)?.userId;
      if (!(await messageableInstructors(ctx)).some((a) => a.userId === other)) throw new ForbiddenError();
    }
    const m = await tx.message.create({ data: { threadId: t.id, senderId: ctx.user.id, body } });
    await tx.messageThread.update({ where: { id: t.id }, data: { updatedAt: new Date() } });
    for (const p of t.participants) if (p.userId !== ctx.user.id) await notify(tx, { userId: p.userId, type: 'message.new', title: body.slice(0, 60), data: { threadId: t.id } });
    return { id: m.id };
  });
}

/** PDPL erasure: redact message bodies/attachments the user authored; returns attachment keys to delete. */
export async function redactMessagesByTx(tx: Tx, userId: string) {
  const msgs = await tx.message.findMany({ where: { senderId: userId }, select: { attachments: true }, take: 10_000 });
  const keys = msgs.flatMap((m) => ((m.attachments as { key?: string }[] | null) ?? []).map((a) => a.key).filter((k): k is string => !!k));
  await tx.message.updateMany({ where: { senderId: userId }, data: { body: '—', attachments: [] } });
  return keys;
}
