export const dynamic = 'force-dynamic';

/** Liveness: process is up (docs/14 §6). No dependencies checked. */
export function GET() {
  return Response.json({ status: 'ok' }, { headers: { 'Cache-Control': 'no-store' } });
}
