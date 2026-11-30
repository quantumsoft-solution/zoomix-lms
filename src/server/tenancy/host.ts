/** Host classification — edge-safe (no DB imports), used by middleware and server. docs/15 §2 */
export type HostKind = { kind: 'platform' } | { kind: 'tenant'; slug?: string; domain?: string } | { kind: 'unknown' };

export interface HostConfig {
  baseDomain: string; // e.g. "zoomix-lms.app" or "localhost"
  platformHost: string; // e.g. "console.zoomix-lms.app"
  devDefaultTenant?: string; // non-production only
  /** Path-deployment mode: every non-platform host serves this one tenant (DECISIONS D39). */
  singleTenantSlug?: string;
  production: boolean;
}

export function hostConfig(): HostConfig {
  return {
    baseDomain: (process.env.PLATFORM_BASE_DOMAIN ?? 'localhost').toLowerCase(),
    platformHost: (process.env.PLATFORM_HOST ?? 'console.localhost').toLowerCase(),
    devDefaultTenant: process.env.DEV_DEFAULT_TENANT,
    singleTenantSlug: process.env.SINGLE_TENANT_SLUG || undefined,
    production: process.env.NODE_ENV === 'production',
  };
}

/** Classify a Host header value. Ports are ignored. */
export function classifyHost(rawHost: string | null | undefined, cfg: HostConfig): HostKind {
  if (!rawHost) return { kind: 'unknown' };
  const host = rawHost.toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  if (!/^[a-z0-9.-]+$/.test(host)) return { kind: 'unknown' };
  if (host === cfg.platformHost) return { kind: 'platform' };
  if (cfg.singleTenantSlug) return { kind: 'tenant', slug: cfg.singleTenantSlug };
  if (host === cfg.baseDomain || host === '127.0.0.1') {
    return !cfg.production && cfg.devDefaultTenant ? { kind: 'tenant', slug: cfg.devDefaultTenant } : { kind: 'unknown' };
  }
  const suffix = `.${cfg.baseDomain}`;
  if (host.endsWith(suffix)) {
    const sub = host.slice(0, -suffix.length);
    // eslint-disable-next-line security/detect-unsafe-regex -- linear: no nested quantifiers, bounded input (reviewed Phase 6)
    if (/^[a-z0-9](?:[a-z0-9-]{0,40}[a-z0-9])?$/.test(sub)) return { kind: 'tenant', slug: sub };
    return { kind: 'unknown' };
  }
  return { kind: 'tenant', domain: host }; // custom domain
}

