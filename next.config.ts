import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

// Path deployment (e.g. quantumsoft.solutions/zoomix-lms → rewrite to this project): basePath + the public
// origin(s) allowed to call Server Actions through the proxy (Next compares Origin with the forwarded host).
const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/$/, '') || undefined;
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);

const config: NextConfig = {
  reactStrictMode: true,
  basePath,
  experimental: allowedOrigins.length ? { serverActions: { allowedOrigins } } : undefined,
  poweredByHeader: false,
  serverExternalPackages: ['@node-rs/argon2', 'exceljs'],
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default withNextIntl(config);
