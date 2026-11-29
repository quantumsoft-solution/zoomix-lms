import { timingSafeEqual } from 'node:crypto';
import { signFileToken, storage } from '@/server/storage/storage';
import { requireTenant } from '@/server/tenancy/context';

export const dynamic = 'force-dynamic';

/** Serves DB-stored objects behind a 5-minute HMAC-signed URL (D45). Key must belong to this host's academy. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const key = u.searchParams.get('key') ?? '';
  const exp = Number(u.searchParams.get('exp') ?? 0);
  const name = u.searchParams.get('name') ?? 'file';
  const sig = u.searchParams.get('sig') ?? '';
  const tenant = await requireTenant();
  const want = signFileToken(key, exp, name);
  if (!key.startsWith(`${tenant.id}/`) || exp < Date.now() / 1000 || sig.length !== want.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return new Response('Not found', { status: 404 });
  const buf = await storage().get(key);
  if (!buf) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(buf), {
    headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${name.replace(/[^\w.-]/g, '_')}"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}
