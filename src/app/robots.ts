import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: '*', allow: ['/', '/ar', '/en'], disallow: ['/ar/app', '/en/app', '/api', '/ar/platform', '/en/platform'] }] };
}
