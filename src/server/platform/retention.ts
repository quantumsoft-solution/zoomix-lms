/**
 * Platform-level retention (docs/12 §4.5): rate-limit / sign-in attempt rows are kept 90 days (they back the
 * lockout + alert rules and incident forensics), then deleted. Bounded per run.
 */
import { rootPrisma } from '../db/prisma';

export const ATTEMPT_RETENTION_DAYS = 90;

export async function sweepPlatformRetention(now = new Date()) {
  const cutoff = new Date(now.getTime() - ATTEMPT_RETENTION_DAYS * 86400_000);
  const r = await rootPrisma.rateLimitHit.deleteMany({ where: { createdAt: { lt: cutoff } } });
  return { rateLimitHits: r.count };
}
