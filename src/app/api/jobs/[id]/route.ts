import { NextResponse } from 'next/server';
import { getSession } from '@/server/auth/session';
import { requireTenant } from '@/server/tenancy/context';
import { tenantDb } from '@/server/db/prisma';

export const dynamic = 'force-dynamic';

/** Job progress for the UI (docs/13 §1). Only the job's creator can read it (tenant-scoped by RLS too). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const tenant = await requireTenant();
  const s = await getSession();
  if (!s || s.twoFactorPending) return new Response('Unauthorized', { status: 401 });
  const { id } = await params;
  const job = await tenantDb(tenant.id).backgroundJob.findFirst({
    where: { id, academyId: tenant.id, createdById: s.user.id },
    select: { id: true, type: true, status: true, progress: true, result: true, error: true },
  });
  if (!job) return new Response('Not found', { status: 404 });
  return NextResponse.json(job, { headers: { 'Cache-Control': 'no-store' } });
}
