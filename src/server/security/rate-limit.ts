/**
 * Rate limiting (docs/12 §5, docs/13 §3) — sliding window in the platform table RateLimitHit.
 * Keys MUST include the academy (or "platform") so one tenant can't exhaust another's budget.
 */
import { rootPrisma } from '../db/prisma';

export interface RateLimiter {
  /** Count + record in one step (every attempt counts). */
  hit(key: string, max: number, windowMs: number): Promise<{ limited: boolean; count: number }>;
  /** Count only (pair with `record` to count failures only). */
  check(key: string, max: number, windowMs: number): Promise<boolean>;
  record(key: string): Promise<void>;
}

export const dbRateLimiter: RateLimiter = {
  async hit(key, max, windowMs) {
    const since = new Date(Date.now() - windowMs);
    const count = await rootPrisma.rateLimitHit.count({ where: { key, createdAt: { gte: since } } });
    if (count >= max) return { limited: true, count };
    await rootPrisma.rateLimitHit.create({ data: { key } });
    return { limited: false, count: count + 1 };
  },
  async check(key, max, windowMs) {
    const since = new Date(Date.now() - windowMs);
    return (await rootPrisma.rateLimitHit.count({ where: { key, createdAt: { gte: since } } })) >= max;
  },
  async record(key) {
    await rootPrisma.rateLimitHit.create({ data: { key } });
  },
};

export const RATE = {
  loginIp: { max: 100, windowMs: 15 * 60_000 }, // all attempts from one IP (NAT-friendly)
  loginAccount: { max: 10, windowMs: 15 * 60_000 }, // FAILED attempts per account (use isLimited/recordFailure)
  resetIp: { max: 5, windowMs: 60 * 60_000 },
  otpSendPhone: { max: 3, windowMs: 15 * 60_000 },
  otpSendIp: { max: 10, windowMs: 60 * 60_000 },
  publicForm: { max: 5, windowMs: 60 * 60_000 },
  verifyPage: { max: 60, windowMs: 60_000 },
  export: { max: 20, windowMs: 60 * 60_000 },
  upload: { max: 60, windowMs: 60 * 60_000 },
  impersonate: { max: 5, windowMs: 60 * 60_000 },
} as const;

export async function limit(scope: string, rule: keyof typeof RATE, ...parts: string[]) {
  const r = RATE[rule];
  return dbRateLimiter.hit(`${scope}:${rule}:${parts.join(':')}`, r.max, r.windowMs);
}

const keyOf = (scope: string, rule: keyof typeof RATE, parts: string[]) => `${scope}:${rule}:${parts.join(':')}`;

/** Failure-only limiting: check before the attempt, record only when it fails. */
export async function isLimited(scope: string, rule: keyof typeof RATE, ...parts: string[]) {
  const r = RATE[rule];
  return dbRateLimiter.check(keyOf(scope, rule, parts), r.max, r.windowMs);
}
export async function recordFailure(scope: string, rule: keyof typeof RATE, ...parts: string[]) {
  await dbRateLimiter.record(keyOf(scope, rule, parts));
}
