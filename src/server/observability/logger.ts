/**
 * Structured JSON logger with PII/secret redaction (docs/12 §4.4, docs/14 §6). Every line carries
 * requestId / academyId / userId when given.
 */
const REDACT = /(password|passwordhash|token|secret|otp|code|cookie|authorization|nationalid|session)/i;

export function scrub(v: unknown, depth = 0): unknown {
  if (depth > 4 || v == null) return v;
  if (Array.isArray(v)) return v.map((x) => scrub(x, depth + 1));
  if (typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) out[k] = REDACT.test(k) ? '[redacted]' : scrub(val, depth + 1);
    return out;
  }
  return v;
}

type Level = 'debug' | 'info' | 'warn' | 'error';
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

function emit(level: Level, msg: string, fields: Record<string, unknown> = {}) {
  const min = (process.env.LOG_LEVEL as Level) ?? 'info';
  if (ORDER[level] < (ORDER[min] ?? 20)) return;
  if (process.env.NODE_ENV === 'test' && level !== 'error') return;
  const line = JSON.stringify({ t: new Date().toISOString(), level, msg, ...(scrub(fields) as object) });
  (level === 'error' ? console.error : console.log)(line);
}

export const log = {
  debug: (m: string, f?: Record<string, unknown>) => emit('debug', m, f),
  info: (m: string, f?: Record<string, unknown>) => emit('info', m, f),
  warn: (m: string, f?: Record<string, unknown>) => emit('warn', m, f),
  error: (m: string, f?: Record<string, unknown>) => emit('error', m, f),
  /** Security events (docs/12 §6) — tagged for alert rules. */
  security: (event: string, f?: Record<string, unknown>) => emit('warn', event, { ...f, security: true }),
};
