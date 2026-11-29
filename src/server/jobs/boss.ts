/**
 * pg-boss bootstrap (docs/14 §2). Queue lives in schema `pgboss`, owned by the app role.
 * Every job payload carries `academyId`; handlers run inside the tenant context (docs/15 §4.4).
 */
import PgBoss from 'pg-boss';

let boss: PgBoss | null = null;
let starting: Promise<PgBoss> | null = null;

export const JOB_DEFAULTS = { retryLimit: 5, retryDelay: 30, retryBackoff: true, expireInSeconds: 15 * 60 } as const;

export async function getBoss(): Promise<PgBoss> {
  if (boss) return boss;
  starting ??= (async () => {
    // Schema is installed by a Prisma migration (owner role); the app never needs CREATE on the database.
    const b = new PgBoss({ connectionString: process.env.DATABASE_URL!, schema: 'pgboss', max: 4, migrate: false });
    b.on('error', (e) => console.error(JSON.stringify({ level: 'error', msg: 'pgboss.error', err: String(e) })));
    await b.start();
    boss = b;
    return b;
  })();
  return starting;
}

/** Ensure queue + its dead-letter queue exist. */
export async function ensureQueue(name: string) {
  const b = await getBoss();
  const dlq = `dlq.${name}`;
  if (!(await b.getQueue(dlq))) await b.createQueue(dlq);
  if (!(await b.getQueue(name))) await b.createQueue(name, { name, deadLetter: dlq, ...JOB_DEFAULTS });
}
