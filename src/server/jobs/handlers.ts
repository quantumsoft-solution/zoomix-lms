/**
 * Job handlers (pure service calls). Each one is idempotent and runs inside its academy's tenant context.
 * The worker (worker.ts) and tests both call these.
 */
import { tenantDb, tenantTx } from '../db/prisma';
import { channelFor } from '../messaging/channels';
import { log } from '../observability/logger';
import type { JobPayload } from './enqueue';

export type Handler = (p: JobPayload) => Promise<void>;
export const handlers: Record<string, Handler> = {};

/** Relay outbox events (docs/14 §1). Provider failure → retry with backoff; never touches the main action. */
handlers['outbox.relay'] = async ({ academyId }) => {
  const db = tenantDb(academyId);
  const due = await db.outboxEvent.findMany({
    where: { academyId, status: 'PENDING', nextAttemptAt: { lte: new Date() } },
    orderBy: { createdAt: 'asc' },
    take: 50,
  });
  for (const ev of due) {
    const p = ev.payload as { userId: string; title: string; body?: string | null; data?: Record<string, unknown> };
    try {
      const user = await db.user.findFirst({ where: { id: p.userId }, select: { email: true, phone: true } });
      const channel = ev.type.replace('notify.', '');
      const to = channel === 'email' ? user?.email : user?.phone;
      if (to) {
        const link = typeof p.data?.link === 'string' ? `\n${p.data.link}` : '';
        await channelFor(channel).send({ to, subject: p.title, text: `${p.body ?? p.title}${link}` });
      }
      await db.outboxEvent.update({ where: { id: ev.id }, data: { status: 'SENT', attempts: { increment: 1 } } });
    } catch (e) {
      const attempts = ev.attempts + 1;
      const failed = attempts >= 8;
      await db.outboxEvent.update({
        where: { id: ev.id },
        data: {
          attempts,
          status: failed ? 'FAILED' : 'PENDING',
          lastError: e instanceof Error ? e.message.slice(0, 300) : 'error',
          nextAttemptAt: new Date(Date.now() + Math.min(3600, 30 * 2 ** attempts) * 1000),
        },
      });
      log.warn('outbox.deliver_failed', { academyId, eventId: ev.id, attempts });
    }
  }
};

/** Generic tracked-job wrapper: updates BackgroundJob status/progress around a body. */
export async function tracked(academyId: string, jobId: string | undefined, body: (progress: (n: number) => Promise<void>) => Promise<unknown>) {
  if (!jobId) return void (await body(async () => {}));
  const db = tenantDb(academyId);
  const job = await db.backgroundJob.findFirst({ where: { id: jobId } });
  if (!job || job.status === 'DONE' || job.status === 'CANCELLED') return; // idempotent
  await db.backgroundJob.update({ where: { id: jobId }, data: { status: 'RUNNING', startedAt: new Date() } });
  try {
    const result = await body((n) => db.backgroundJob.update({ where: { id: jobId }, data: { progress: Math.min(99, Math.round(n)) } }).then(() => {}));
    await tenantTx(academyId, (tx) =>
      tx.backgroundJob.update({ where: { id: jobId }, data: { status: 'DONE', progress: 100, finishedAt: new Date(), result: (result ?? null) as never } }),
    );
  } catch (e) {
    await db.backgroundJob.update({ where: { id: jobId }, data: { status: 'FAILED', error: e instanceof Error ? e.message.slice(0, 300) : 'error', finishedAt: new Date() } });
    throw e; // let pg-boss retry / dead-letter
  }
}
