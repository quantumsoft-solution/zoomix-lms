/**
 * Error tracking (docs/14 §6) behind an `ErrorReporter` interface. Default: structured log only. When `SENTRY_DSN`
 * is set, events go to Sentry's store API over HTTPS (no SDK dependency, 2 s timeout, never throws).
 * PII scrubbing (docs/12 §4.4): no request bodies, cookies, headers or user data — only the error type/message,
 * a trimmed stack, the route/module and correlation tags (requestId, academyId, userId as opaque ids).
 */
import { randomUUID } from 'node:crypto';
import { log, scrub } from './logger';

export interface ErrorContext {
  requestId?: string | null;
  academyId?: string | null;
  userId?: string | null;
  where: string; // e.g. "action:payments.record", "route:/api/uploads", "job:report.export"
}

export interface ErrorReporter {
  report(err: unknown, ctx: ErrorContext): Promise<void>;
}

const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
const PHONE = /\b0?1[0125]\d{8}\b/g;
const NID = /\b\d{14}\b/g;
/** Remove anything that looks like personal data from free text (error messages can echo input). */
export function scrubText(s: string) {
  return s.replace(EMAIL, '[email]').replace(PHONE, '[phone]').replace(NID, '[nid]').slice(0, 1000);
}

function parseDsn(dsn: string) {
  const u = new URL(dsn);
  return { key: u.username, url: `${u.protocol}//${u.host}/api/${u.pathname.replace(/^\//, '')}/store/` };
}

class SentryReporter implements ErrorReporter {
  constructor(private dsn: { key: string; url: string }) {}
  async report(err: unknown, ctx: ErrorContext) {
    const e = err instanceof Error ? err : new Error(String(err));
    const event = {
      event_id: randomUUID().replace(/-/g, ''),
      timestamp: new Date().toISOString(),
      level: 'error',
      platform: 'node',
      environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
      transaction: ctx.where,
      exception: { values: [{ type: e.name, value: scrubText(e.message), stacktrace: { frames: (e.stack ?? '').split('\n').slice(1, 15).map((l) => ({ function: scrubText(l.trim()) })) } }] },
      tags: scrub({ requestId: ctx.requestId, academyId: ctx.academyId }) as Record<string, string>,
      user: ctx.userId ? { id: ctx.userId } : undefined,
    };
    await fetch(this.dsn.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${this.dsn.key}, sentry_client=zoomix/1.0` },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(2000),
    }).catch(() => undefined);
  }
}

class LogReporter implements ErrorReporter {
  async report(err: unknown, ctx: ErrorContext) {
    log.error('error.reported', { ...ctx, err: scrubText(err instanceof Error ? `${err.name}: ${err.message}` : String(err)) });
  }
}

let reporter: ErrorReporter | null = null;
export function errorReporter(): ErrorReporter {
  if (!reporter) {
    const dsn = process.env.SENTRY_DSN;
    reporter = dsn ? new SentryReporter(parseDsn(dsn)) : new LogReporter();
  }
  return reporter;
}

/** Fire-and-forget; never throws into the caller. */
export function reportError(err: unknown, ctx: ErrorContext) {
  void errorReporter().report(err, ctx).catch(() => undefined);
}
