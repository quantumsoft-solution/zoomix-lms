/**
 * Tenant resolution by Host (docs/15 §2). Pure-ish: no Next imports, so it's testable.
 */
import type { Academy } from '@prisma/client';
import { rootPrisma } from '../db/prisma';

import { classifyHost, hostConfig, type HostKind, type HostConfig } from './host';
export { classifyHost, hostConfig, type HostKind, type HostConfig };

export type Tenant = Pick<Academy, 'id' | 'slug' | 'nameAr' | 'nameEn' | 'status' | 'maxStudents' | 'maxBranches' | 'storageQuotaMb'>;

const TTL_MS = 60_000;
const cache = new Map<string, { at: number; value: Tenant | null }>();

export async function findTenant(kind: HostKind): Promise<Tenant | null> {
  if (kind.kind !== 'tenant') return null;
  const key = kind.slug ? `s:${kind.slug}` : `d:${kind.domain}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const select = { id: true, slug: true, nameAr: true, nameEn: true, status: true, maxStudents: true, maxBranches: true, storageQuotaMb: true } as const;
  const value = kind.slug
    ? await rootPrisma.academy.findUnique({ where: { slug: kind.slug }, select })
    : await rootPrisma.academy.findUnique({ where: { customDomain: kind.domain! }, select });
  const usable = value && value.status !== 'DELETED' ? value : null;
  cache.set(key, { at: Date.now(), value: usable });
  return usable;
}

export function invalidateTenantCache() {
  cache.clear();
}
