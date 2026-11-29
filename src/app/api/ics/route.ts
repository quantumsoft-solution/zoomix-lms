import { guardedRoute } from '@/server/core/route';
import { icsFor } from '@/server/services/schedule';
import { getSettings } from '@/server/settings';

export const dynamic = 'force-dynamic';

/** .ics export of the caller's own scoped schedule (M6). */
export const GET = guardedRoute({ module: 'schedule', action: 'view' }, async (ctx) => {
  const s = await getSettings(ctx.db, ctx.academyId);
  const body = await icsFor(ctx, s['academy.nameEn']);
  return new Response(body, { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="schedule.ics"', 'Cache-Control': 'no-store' } });
});
