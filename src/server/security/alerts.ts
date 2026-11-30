/**
 * Security alert rules (docs/12 §6). Counters live in the RateLimitHit table (same sliding window); when a counter
 * reaches its threshold the alert fires once per window: an `alert.*` security log line (for the log/alert
 * pipeline) + an in-app notification to the academy's admins. Never throws into the caller.
 */
import { dbRateLimiter } from './rate-limit';
import { log } from '../observability/logger';
import { tenantTx } from '../db/prisma';
import { notify } from '../services/notifications';

export const ALERT_RULES = {
  failedLogins: { threshold: 20, windowMs: 5 * 60_000 }, // per tenant
  permissionDenials: { threshold: 50, windowMs: 5 * 60_000 }, // per user
} as const;
export const LARGE_EXPORT_ROWS = 1000;

async function raise(academyId: string | null, rule: string, fields: Record<string, unknown>) {
  log.security(`alert.${rule}`, { academyId, ...fields, alert: true });
  if (!academyId) return;
  await tenantTx(academyId, async (tx) => {
    const admins = await tx.user.findMany({ where: { role: 'ADMIN', isActive: true, deletedAt: null }, select: { id: true }, take: 20 });
    for (const a of admins) await notify(tx, { userId: a.id, type: 'security.alert', title: rule, data: fields, channels: ['inApp'] });
  });
}

/** Count an event; fires the alert exactly when the window's count reaches the threshold. */
export async function securitySignal(rule: keyof typeof ALERT_RULES, academyId: string, subject: string, fields: Record<string, unknown> = {}) {
  try {
    const r = ALERT_RULES[rule];
    const { count } = await dbRateLimiter.hit(`${academyId}:alert:${rule}:${subject}`, r.threshold + 1, r.windowMs);
    if (count === r.threshold) await raise(academyId, rule, { subject, count, windowMinutes: r.windowMs / 60_000, ...fields });
    return count;
  } catch (e) {
    log.warn('alert.signal_failed', { rule, err: String(e) });
    return 0;
  }
}

/** Immediate alerts: large exports, support sessions (impersonation). */
export async function securityAlert(rule: 'largeExport' | 'impersonation', academyId: string | null, fields: Record<string, unknown>) {
  try {
    await raise(academyId, rule, fields);
  } catch (e) {
    log.warn('alert.raise_failed', { rule, err: String(e) });
  }
}
