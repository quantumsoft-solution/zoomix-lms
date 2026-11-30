import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { routing } from './i18n/routing';
import { SESSION_COOKIE } from './server/auth/constants';
import { classifyHost, type HostConfig } from './server/tenancy/host';

const intl = createMiddleware(routing);

function cfg(): HostConfig {
  return {
    baseDomain: (process.env.PLATFORM_BASE_DOMAIN ?? 'localhost').toLowerCase(),
    platformHost: (process.env.PLATFORM_HOST ?? 'console.localhost').toLowerCase(),
    devDefaultTenant: process.env.DEV_DEFAULT_TENANT,
    singleTenantSlug: process.env.SINGLE_TENANT_SLUG || undefined,
    production: process.env.NODE_ENV === 'production',
  };
}

/** Strict nonce-based CSP (docs/12 §5). Dev adds 'unsafe-eval' for React refresh. */
function csp(nonce: string) {
  const dev = process.env.NODE_ENV !== 'production';
  return [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob:`, // S3 signed-URL host is added explicitly when uploads land (Phase 3)
    `font-src 'self' data:`,
    `connect-src 'self'${dev ? ' ws: wss:' : ''}`,
    `frame-ancestors 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `object-src 'none'`,
    `report-uri ${(process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/$/, '')}/api/csp-report`,
  ].join('; ');
}

function withSecurity(res: NextResponse, nonce: string, requestId: string) {
  res.headers.set('Content-Security-Policy', csp(nonce));
  res.headers.set('X-Request-Id', requestId);
  res.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  res.headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  if (process.env.NODE_ENV === 'production') {
    res.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  }
  return res;
}

export default function middleware(req: NextRequest) {
  // NUL bytes are never valid input (PostgreSQL rejects them in text → 500). Found by the Phase 6 ZAP active scan.
  if (/%00/.test(req.nextUrl.pathname + req.nextUrl.search)) return new NextResponse('Bad Request', { status: 400 });
  const nonce = btoa(crypto.randomUUID());
  const requestId = crypto.randomUUID();
  // Never trust client-supplied values for these headers: overwrite them.
  req.headers.set('x-nonce', nonce);
  req.headers.set('x-request-id', requestId);
  req.headers.set('x-pathname', req.nextUrl.pathname);
  req.headers.set('Content-Security-Policy', csp(nonce));

  const { pathname } = req.nextUrl;
  // Files (robots.txt, sitemap.xml, icons…): no HTML → strictest CSP, no locale handling.
  if (/\.[a-z0-9]+$/i.test(pathname)) {
    const res = NextResponse.next();
    res.headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    res.headers.set('X-Request-Id', requestId);
    res.headers.set('Cross-Origin-Resource-Policy', 'same-origin');
    return res;
  }
  if (pathname.startsWith('/api/')) {
    return withSecurity(NextResponse.next({ request: { headers: req.headers } }), nonce, requestId);
  }
  const host = classifyHost(req.headers.get('host'), cfg());
  const loc = pathname.match(/^\/(ar|en)(?=\/|$)/)?.[1];
  const isPlatformPath = /^\/(ar|en)\/platform(\/|$)/.test(pathname);

  if (host.kind === 'unknown') return withSecurity(new NextResponse('Not found', { status: 404 }), nonce, requestId);
  if (host.kind === 'platform' && !isPlatformPath) {
    const url = req.nextUrl.clone();
    url.pathname = `/${loc ?? 'ar'}/platform`;
    return withSecurity(NextResponse.redirect(url), nonce, requestId);
  }
  if (host.kind === 'tenant' && isPlatformPath) return withSecurity(new NextResponse('Not found', { status: 404 }), nonce, requestId);

  // Cheap gate only — real authentication & authorization happen on the server for every request.
  const m = pathname.match(/^\/(ar|en)\/app(\/|$)/);
  const hasCookie = req.cookies.get(SESSION_COOKIE) || req.cookies.get(`__Host-${SESSION_COOKIE}`);
  if (m && !hasCookie) {
    const url = req.nextUrl.clone();
    url.pathname = `/${m[1]}/login`;
    url.searchParams.set('next', pathname);
    return withSecurity(NextResponse.redirect(url), nonce, requestId);
  }
  const res = intl(req);
  return withSecurity(res, nonce, requestId);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|_vercel).*)'],
};
