import 'server-only';
import { cache } from 'react';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { classifyHost, findTenant, hostConfig, type Tenant } from './resolve';

/** Resolve the academy for this request from the Host header only (docs/15 §2). Unknown → 404. */
export const requireTenant = cache(async (): Promise<Tenant> => {
  const h = await headers();
  const kind = classifyHost(h.get('host'), hostConfig());
  const tenant = await findTenant(kind);
  if (!tenant) notFound();
  return tenant;
});

export const isPlatformHost = cache(async (): Promise<boolean> => {
  const h = await headers();
  return classifyHost(h.get('host'), hostConfig()).kind === 'platform';
});
