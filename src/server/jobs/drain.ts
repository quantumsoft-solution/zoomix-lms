/**
 * Serverless job draining (Vercel has no long-running worker): fetch + run jobs for a time budget.
 * Same handlers, same retries/DLQ semantics (pg-boss fail() → retry with backoff → dead letter).
 */
import { ensureQueue, getBoss } from './boss';
import { handlers } from './handlers';
import { log } from '../observability/logger';
import { reportError } from '../observability/errors';

let registered = false;
async function registerAll() {
  if (registered) return;
  await import('../services/users-import');
  await import('../services/data-migration');
  await import('../services/privacy');
  await import('../services/audit-log');
  await import('../services/payments');
  await import('../services/stats');
  await import('../services/kpis');
  await import('../services/reports');
  await import('../services/certificates');
  await import('../platform/tenant-data');
  registered = true;
}

export async function drainQueues(budgetMs = 20_000, only?: string[]) {
  await registerAll();
  const boss = await getBoss();
  const deadline = Date.now() + budgetMs;
  let processed = 0;
  for (const name of only ?? Object.keys(handlers)) {
    await ensureQueue(name);
    while (Date.now() < deadline) {
      const jobs = await boss.fetch(name, { batchSize: 5 });
      if (!jobs?.length) break;
      for (const job of jobs) {
        try {
          const data = job.data as { academyId?: string };
          if (!data?.academyId) throw new Error('job without academyId → DLQ (docs/15 §4.4)');
          await handlers[name](job.data as never);
          await boss.complete(name, job.id);
          processed++;
        } catch (e) {
          await boss.fail(name, job.id, { message: e instanceof Error ? e.message : String(e) });
          log.warn('jobs.failed', { name, jobId: job.id });
          reportError(e, { where: `job:${name}`, academyId: (job.data as { academyId?: string })?.academyId });
        }
      }
    }
  }
  return processed;
}

/** Enqueue one outbox relay per active academy (singleton per 30s window). */
export async function enqueueRelays() {
  const { rootPrisma } = await import('../db/prisma');
  const { enqueue } = await import('./enqueue');
  const academies = await rootPrisma.academy.findMany({ where: { status: { in: ['ACTIVE', 'ONBOARDING', 'SUSPENDED'] } }, select: { id: true }, take: 1000 });
  const win = Math.floor(Date.now() / 30_000);
  const day = new Date().toISOString().slice(0, 10);
  // support-session auto-expiry notifications + purges whose 30-day grace ended (docs/15 §5, §8)
  const { sweepExpiredGrants } = await import('../platform/support');
  const { enqueueDuePurges } = await import('../platform/tenant-data');
  await sweepExpiredGrants().catch((e) => log.warn('support.sweep_failed', { err: String(e) }));
  await enqueueDuePurges().catch((e) => log.warn('purge.enqueue_failed', { err: String(e) }));
  const { sweepPlatformRetention } = await import('../platform/retention');
  await sweepPlatformRetention().catch((e) => log.warn('retention.sweep_failed', { err: String(e) }));
  for (const a of academies) {
    await enqueue('outbox.relay', { academyId: a.id }, { singletonKey: `relay:${a.id}:${win}` });
    // daily finance job (overdue + reminders) — once per academy per day (docs/05 M12)
    await enqueue('finance.daily', { academyId: a.id }, { singletonKey: `finance:${a.id}:${day}` });
    // stats + certificate eligibility + survey rounds (docs/05 M13/M17, docs/13 dashboards)
    await enqueue('academy.daily', { academyId: a.id }, { singletonKey: `academy:${a.id}:${day}` });
  }
}

/** Serverless mode: after a successful action, relay this academy's outbox and drain queues (non-blocking). */
export async function afterActionDrain(academyId: string) {
  if (process.env.JOBS_INLINE_DRAIN !== '1') return;
  try {
    const { after } = await import('next/server');
    after(async () => {
      try {
        const { enqueue } = await import('./enqueue');
        await enqueue('outbox.relay', { academyId }, { singletonKey: `relay:${academyId}:${Math.floor(Date.now() / 5_000)}` });
        await drainQueues(15_000);
      } catch (e) {
        log.warn('jobs.inline_drain_failed', { err: e instanceof Error ? e.message : String(e) });
      }
    });
  } catch {
    /* not in a request scope */
  }
}
