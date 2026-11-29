import { timingSafeEqual } from 'node:crypto';
import { drainQueues, enqueueRelays } from '@/server/jobs/drain';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Vercel Cron safety net (docs/14 §2): relays every academy's outbox and drains queues. Bearer CRON_SECRET. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET ?? '';
  const got = (req.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  if (!secret || got.length !== secret.length || !timingSafeEqual(Buffer.from(got), Buffer.from(secret))) return new Response('Unauthorized', { status: 401 });
  await enqueueRelays();
  const processed = await drainQueues(50_000);
  return Response.json({ processed }, { headers: { 'Cache-Control': 'no-store' } });
}
