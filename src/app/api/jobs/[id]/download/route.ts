import { getSession } from '@/server/auth/session';
import { requireTenant } from '@/server/tenancy/context';
import { tenantDb } from '@/server/db/prisma';
import { signTenantUrl } from '@/server/storage/storage';

export const dynamic = 'force-dynamic';

/** Download a finished job's file: creator only, tenant-prefixed key, 5-minute signed URL (docs/12 §3). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const tenant = await requireTenant();
  const s = await getSession();
  if (!s || s.twoFactorPending) return new Response('Unauthorized', { status: 401 });
  const { id } = await params;
  // creator only — except the full academy export, which any (non-support-session) Admin may fetch (docs/15 §8)
  const job = await tenantDb(tenant.id).backgroundJob.findFirst({
    where: { id, academyId: tenant.id, status: 'DONE', OR: [{ createdById: s.user.id }, ...(s.user.role === 'ADMIN' ? [{ type: 'tenant.export' }] : [])] },
  });
  if (job?.type === 'tenant.export' && (s.user.role !== 'ADMIN' || s.user.impersonatorId)) return new Response('Forbidden', { status: 403 });
  // personal-data exports can't leave through a support session either (docs/15 §5)
  if (job?.type === 'privacy.export' && s.user.impersonatorId) return new Response('Forbidden', { status: 403 });
  const result = job?.result as { key?: string; filename?: string } | null;
  if (!result?.key) return new Response('Not found', { status: 404 });
  const url = await signTenantUrl(tenant.id, result.key, result.filename ?? 'export.xlsx');
  return Response.redirect(url, 302);
}
