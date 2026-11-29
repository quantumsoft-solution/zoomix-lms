import { getTranslations } from 'next-intl/server';
import { Video } from 'lucide-react';
import { Card, CardHeader, PageHeader } from '@/components/ui/card';
import { ModeChip, StatusChip } from '@/components/ui/chip';
import { Button } from '@/components/ui/button';
import { A } from '@/components/ui/a';
import { formatDate, formatTime } from '@/lib/format';
import { can } from '@/server/auth/permissions';
import { getSettings } from '@/server/settings';
import { sessionRoster } from '@/server/services/attendance';
import { absenceState } from '@/server/services/attendance';
import type { UserCtx } from '@/server/ctx';
import { AttendanceScreen } from '@/components/attendance/attendance-screen';
import { SessionTools } from './session-tools';

/** Session page: attendance (J-I2 / J-R6) + links, cancel, makeup (J-I7). */
export async function SessionPage({ ctx, locale, id, back }: { ctx: UserCtx; locale: string; id: string; back: string }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const [{ session: s, rows }, settings] = await Promise.all([sessionRoster(ctx, id), getSettings(ctx.db, ctx.academyId)]);
  const tz = settings['academy.timezone'];
  const limitPct = s.group.level.absenceLimitPercent ?? settings['attendance.absenceLimitPercent'];
  const now = Date.now();
  const closes = s.endAt.getTime() + settings['attendance.recordWindowAfterHours'] * 3600_000;
  const opens = s.startAt.getTime() - settings['attendance.recordWindowBeforeMinutes'] * 60_000;
  const canRecord = can(ctx.user, 'attendance', 'record') && s.status !== 'CANCELLED' && (ctx.user.role !== 'INSTRUCTOR' || (now >= opens && now <= closes));
  const requireReason = ctx.user.role === 'RECEPTIONIST' || (ctx.user.role === 'ADMIN' && rows.some((r) => r.mark));
  const canEditSession = can(ctx.user, 'schedule', 'update') && ['INSTRUCTOR', 'ADMIN', 'MANAGER'].includes(ctx.user.role);
  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-2"><bdi dir="ltr">{s.group.code}</bdi> · {t('conflicts.session', { index: s.index })}</span>}
        description={`${formatDate(s.startAt, locale, { weekday: 'long', day: 'numeric', month: 'long' }, tz)} · ${formatTime(s.startAt, locale, tz)}–${formatTime(s.endAt, locale, tz)}${s.room ? ` · ${ar ? s.room.name : (s.room.nameEn ?? s.room.name)}` : ''}`}
        actions={
          <>
            <ModeChip mode={s.group.deliveryMode} label={t(`mode.${s.group.deliveryMode}`)} />
            <StatusChip status={s.status} label={t(`status.${s.status}`)} />
            {s.meetingUrl ? <Button asChild size="sm" variant="secondary"><a href={s.meetingUrl} target="_blank" rel="noopener noreferrer"><Video />{t('sch.join')}</a></Button> : null}
            <A className="text-primary-600 font-medium" href={back}>{t('common.back')}</A>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader title={t('att.title')} sub={s.sessionPlan ? (ar ? s.sessionPlan.titleAr : s.sessionPlan.titleEn) : undefined} />
          {canRecord ? (
            <AttendanceScreen
              sessionId={s.id}
              requireReason={requireReason}
              rows={rows.map((r) => ({ enrollmentId: r.enrollmentId, name: ar ? r.student.nameAr : r.student.nameEn, mode: r.mode, status: r.mark?.status ?? null, absences: r.absences, limit: absenceState(r.absences, s.group.level.sessionsCount, limitPct, 1).limit, exceeded: r.absenceExceeded }))}
            />
          ) : (
            <ul>
              {rows.map((r) => (
                <li key={r.enrollmentId} className="flex items-center justify-between py-2 border-b border-border last:border-0">
                  <span>{ar ? r.student.nameAr : r.student.nameEn}</span>
                  {r.mark ? <StatusChip status={r.mark.status} label={t(`status.${r.mark.status}`)} /> : <span className="text-subtle">—</span>}
                </li>
              ))}
            </ul>
          )}
        </Card>
        {canEditSession ? (
          <Card>
            <SessionTools sessionId={s.id} status={s.status} meetingUrl={s.meetingUrl} recordingUrl={s.recordingUrl} defaultStart={s.startAt.toISOString()} durationMin={Math.round((s.endAt.getTime() - s.startAt.getTime()) / 60000)} />
          </Card>
        ) : null}
      </div>
    </>
  );
}
