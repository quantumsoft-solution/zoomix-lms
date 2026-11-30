/**
 * Job worker process: `pnpm jobs`. Registers every handler, a per-academy outbox relay schedule, and fair
 * per-tenant concurrency (docs/13 §3).
 */
import fs from 'node:fs';
if (fs.existsSync('.env')) {
  for (const line of fs.readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)="?(.*?)"?$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

async function main() {
  const { getBoss, ensureQueue } = await import('./boss');
  const { handlers } = await import('./handlers');
  // modules that register job handlers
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
  const { rootPrisma } = await import('../db/prisma');
  const { log } = await import('../observability/logger');
  const boss = await getBoss();

  for (const [name, handler] of Object.entries(handlers)) {
    await ensureQueue(name);
    await boss.work(name, { batchSize: 1, pollingIntervalSeconds: 2 }, async ([job]) => {
      const data = job.data as { academyId?: string };
      if (!data?.academyId) throw new Error('job without academyId → DLQ (docs/15 §4.4)');
      await handler(job.data as never);
    });
    log.info('jobs.registered', { name });
  }

  // Fan-out: every 30s enqueue one outbox relay per active academy (singleton per academy+window).
  const { enqueueRelays } = await import('./drain');
  const tick = async () => {
    void rootPrisma;
    await enqueueRelays(); // outbox relay per academy + daily finance job
  };
  await tick();
  setInterval(() => void tick().catch((e) => log.error('jobs.tick_failed', { err: String(e) })), 30_000);
  log.info('jobs.worker_started', {});
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
