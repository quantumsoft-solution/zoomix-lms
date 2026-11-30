import { requestMeta } from '@/server/auth/session';
import { limit } from '@/server/security/rate-limit';
import { log } from '@/server/observability/logger';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 8 * 1024;
const clip = (v: unknown, n = 200) => (typeof v === 'string' ? v.slice(0, n) : undefined);

/**
 * CSP violation reports (docs/12 §5, ASVS V14.4.3): browsers POST here (`report-uri`). Public by nature, so it is
 * size-capped, rate-limited per IP, stores nothing and only emits a `csp.violation` security log line.
 */
export async function POST(req: Request) {
  const meta = await requestMeta();
  if ((await limit('platform', 'verifyPage', `csp:${meta.ip ?? 'na'}`)).limited) return new Response(null, { status: 204 });
  const text = (await req.text()).slice(0, MAX_BYTES);
  try {
    const body = JSON.parse(text) as Record<string, unknown>;
    const r = (body['csp-report'] ?? (Array.isArray(body) ? (body[0] as Record<string, unknown>)?.body : body)) as Record<string, unknown> | undefined;
    if (r) log.security('csp.violation', { directive: clip(r['violated-directive'] ?? r.effectiveDirective), blocked: clip(r['blocked-uri'] ?? r.blockedURL), page: clip(r['document-uri'] ?? r.documentURL), requestId: meta.requestId });
  } catch {
    /* malformed report — ignore */
  }
  return new Response(null, { status: 204 });
}
