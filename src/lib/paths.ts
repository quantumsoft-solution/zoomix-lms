/**
 * Deployment base path (e.g. "/zoomix-lms" when served under quantumsoft.solutions/zoomix-lms).
 * Next's <Link>, router.push and redirect() add it automatically; raw <a>, fetch() and window URLs use these.
 */
export const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/$/, '');

export function withBase(href: string): string {
  if (!BASE_PATH || !href.startsWith('/') || href.startsWith('//') || href.startsWith(`${BASE_PATH}/`) || href === BASE_PATH) return href;
  return `${BASE_PATH}${href}`;
}
