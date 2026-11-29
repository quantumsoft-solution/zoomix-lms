import { getTranslations } from 'next-intl/server';
import { CalendarPlus, ChevronLeft, ChevronRight, Video } from 'lucide-react';
import { Card, PageHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ModeChip, StatusChip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { A } from '@/components/ui/a';
import { formatDate, formatTime, zonedParts, zonedTimeToUtc } from '@/lib/format';
import { calendar, calendarIndex } from '@/server/services/schedule';
import { getSettings } from '@/server/settings';
import { can } from '@/server/auth/permissions';
import type { UserCtx } from '@/server/ctx';

/** Week list view (docs/06 Schedule): Saturday-start week, academy timezone, scope-filtered. */
/** Rows rendered per day before collapsing behind a "show all" link (docs/13: bounded lists — Phase 5 perf pass). */
const PER_DAY = 25;

export async function WeekSchedule({ ctx, locale, base, sessionBase, week, branchId, day }: { ctx: UserCtx; locale: string; base: string; sessionBase?: string; week?: string; branchId?: string | null; day?: string }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const settings = await getSettings(ctx.db, ctx.academyId);
  const tz = settings['academy.timezone'];
  const ws = settings['academy.weekStart'];
  // anchor: requested week (YYYY-MM-DD) or today in academy tz
  const today = zonedParts(new Date(), tz);
  const anchor = week && /^\d{4}-\d{2}-\d{2}$/.test(week) ? new Date(`${week}T12:00:00Z`) : new Date(Date.UTC(today.year, today.month - 1, today.day, 12));
  const back = (anchor.getUTCDay() - ws + 7) % 7;
  const start = new Date(anchor.getTime() - back * 86400_000);
  const days = Array.from({ length: 7 }, (_, i) => new Date(start.getTime() + i * 86400_000));
  const from = zonedTimeToUtc(start.getUTCFullYear(), start.getUTCMonth() + 1, start.getUTCDate(), '00:00', tz);
  const to = new Date(from.getTime() + 7 * 86400_000);
  const index = await calendarIndex(ctx, { from, to, branchId: branchId ?? undefined });
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const prev = iso(new Date(start.getTime() - 7 * 86400_000));
  const next = iso(new Date(start.getTime() + 7 * 86400_000));
  const todayIso = `${today.year}-${String(today.month).padStart(2, '0')}-${String(today.day).padStart(2, '0')}`;
  const canAttend = can(ctx.user, 'attendance', 'record') && sessionBase;
  const dayKey = (d: Date) => {
    const p = zonedParts(d, tz);
    return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
  };
  const dayCount = new Map<string, number>();
  const wanted: string[] = [];
  for (const r of index) {
    const k = dayKey(r.startAt);
    const n = (dayCount.get(k) ?? 0) + 1;
    dayCount.set(k, n);
    if (day ? day === k : n <= PER_DAY) wanted.push(r.id);
  }
  const rows = wanted.length ? await calendar(ctx, { from, to, branchId: branchId ?? undefined, ids: wanted }) : [];
  const byDay = new Map<string, typeof rows>();
  for (const r of rows) {
    const k = dayKey(r.startAt);
    (byDay.get(k) ?? byDay.set(k, []).get(k)!).push(r);
  }
  const weekParam = week ? `week=${week}&` : '';
  return (
    <>
      <PageHeader
        title={t('sch.title')}
        description={`${formatDate(days[0], locale, { day: 'numeric', month: 'long' }, 'UTC')} — ${formatDate(days[6], locale, { day: 'numeric', month: 'long', year: 'numeric' }, 'UTC')}`}
        actions={
          <>
            <Button asChild variant="secondary" size="sm"><A href={`${base}?week=${prev}`} aria-label={t('sch.prevWeek')}>{ar ? <ChevronRight /> : <ChevronLeft />}</A></Button>
            <Button asChild variant="secondary" size="sm"><A href={base}>{t('sch.today')}</A></Button>
            <Button asChild variant="secondary" size="sm"><A href={`${base}?week=${next}`} aria-label={t('sch.nextWeek')}>{ar ? <ChevronLeft /> : <ChevronRight />}</A></Button>
            <Button asChild variant="ghost" size="sm"><A href="/api/ics" download><CalendarPlus />{t('sch.exportIcs')}</A></Button>
          </>
        }
      />
      {index.length === 0 ? <Card><EmptyState title={t('sch.noSessions')} /></Card> : null}
      <div className="flex flex-col gap-4">
        {days.map((d) => {
          const key = iso(d);
          const items = byDay.get(key) ?? [];
          const total = dayCount.get(key) ?? 0;
          if (!items.length || (day && day !== key)) return null;
          return (
            <section key={key}>
              <h2 className={`text-small font-semibold mb-2 ${key === todayIso ? 'text-primary-600' : 'text-muted'}`}>{formatDate(d, locale, { weekday: 'long', day: 'numeric', month: 'short' }, 'UTC')}</h2>
              <Card className="p-0 overflow-hidden">
                {items.map((s) => (
                  <div key={s.id} className="flex items-center gap-3 px-4 py-3 border-b border-border last:border-0">
                    <div className="w-[62px] text-center bg-surface-2 border border-border rounded-[10px] py-1.5 font-bold leading-[18px] num shrink-0">
                      {formatTime(s.startAt, locale, tz)}
                      <small className="block font-medium text-muted text-[11px]">{formatTime(s.endAt, locale, tz)}</small>
                    </div>
                    <div className="flex-1 min-w-0">
                      <b className="block font-semibold truncate">{ar ? s.group.level.program.nameAr : s.group.level.program.nameEn} — {s.sessionPlan ? (ar ? s.sessionPlan.titleAr : s.sessionPlan.titleEn) : t('conflicts.session', { index: s.index })}</b>
                      <span className="text-caption text-muted"><bdi dir="ltr">{s.group.code}</bdi> · {s.group.deliveryMode === 'ONLINE' ? t('sch.online') : `${ar ? s.group.branch.nameAr : s.group.branch.nameEn}${s.room ? ` · ${ar ? s.room.name : (s.room.nameEn ?? s.room.name)}` : ''}`}{s.instructor?.instructorProfile ? ` · ${ar ? s.instructor.instructorProfile.nameAr : s.instructor.instructorProfile.nameEn}` : ''}</span>
                    </div>
                    <div className="hidden sm:block"><ModeChip mode={s.group.deliveryMode} label={t(`mode.${s.group.deliveryMode}`)} /></div>
                    <StatusChip status={s.status} label={t(`status.${s.status}`)} />
                    {s.meetingUrl && s.status !== 'CANCELLED' && s.group.deliveryMode !== 'IN_PERSON' ? <Button asChild size="sm" variant="secondary"><a href={s.meetingUrl} target="_blank" rel="noopener noreferrer"><Video />{t('sch.join')}</a></Button> : null}
                    {canAttend ? <Button asChild size="sm" variant={key === todayIso ? 'primary' : 'ghost'}><A href={`${sessionBase}/${s.id}`}>{t('sch.takeAttendance')}</A></Button> : null}
                  </div>
                ))}
                {items.length < total ? (
                  <div className="px-4 py-3 border-t border-border">
                    <A className="text-primary-600 font-medium" href={`${base}?${weekParam}day=${key}`}>{t('sch.showAllDay', { count: total })}</A>
                  </div>
                ) : null}
              </Card>
            </section>
          );
        })}
      </div>
    </>
  );
}
