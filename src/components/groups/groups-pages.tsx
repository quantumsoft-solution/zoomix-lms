import { GroupTabsNav } from '@/components/academic/group-tabs';
import { getTranslations } from 'next-intl/server';
import { Plus } from 'lucide-react';
import { Card, CardHeader, PageHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { DataTable, Who } from '@/components/ui/table';
import { Avatar } from '@/components/ui/avatar';
import { Chip, ModeChip, StatusChip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { Progress } from '@/components/ui/progress';
import { formatDate, formatTime } from '@/lib/format';
import { can } from '@/server/auth/permissions';
import { getSettings } from '@/server/settings';
import { getGroup, groupWizardOptions, listGroups } from '@/server/services/groups';
import type { UserCtx } from '@/server/ctx';
import { GroupWizard } from './group-wizard';
import { AssignInstructorForm, GroupStatusControls } from './group-controls';
import { A } from '@/components/ui/a';

export async function GroupsListPage({ ctx, locale, base, sp, branchFilter, mine }: { ctx: UserCtx; locale: string; base: string; sp: Record<string, string | undefined>; branchFilter?: string | null; mine?: boolean }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const page = await listGroups(ctx, { q: sp.q, status: sp.status, branchId: branchFilter ?? undefined, cursor: sp.cursor });
  const next = page.nextCursor ? `${base}?${new URLSearchParams({ ...(sp as Record<string, string>), cursor: page.nextCursor })}` : null;
  const sel = 'h-10 rounded-md border border-border-strong bg-surface px-3 pe-9 select-chevron appearance-none bg-no-repeat';
  return (
    <>
      <PageHeader title={mine ? t('groups.myTitle') : t('groups.title')} description={t('groups.subtitle')} actions={can(ctx.user, 'groups', 'create') ? <Button asChild><A href={`${base}/new`}><Plus />{t('groups.new')}</A></Button> : null} />
      <form method="get" className="flex flex-wrap gap-2.5 mb-4">
        <input name="q" defaultValue={sp.q} placeholder={t('groups.searchCode')} aria-label={t('groups.searchCode')} dir="ltr" className="h-10 flex-1 min-w-48 rounded-md border border-border-strong bg-surface px-3" />
        <select name="status" defaultValue={sp.status ?? ''} aria-label={t('common.status')} className={sel}>
          <option value="">{t('groups.allStatuses')}</option>
          {['PLANNED', 'OPEN', 'RUNNING', 'COMPLETED', 'CANCELLED'].map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
        </select>
        <button className="h-10 px-4 rounded-md bg-primary-600 text-white font-semibold cursor-pointer">{t('common.apply')}</button>
      </form>
      <Card>
        <DataTable
          rows={page.items}
          rowKey={(g) => g.id}
          onRowHref={(g) => `${base}/${g.id}`}
          empty={<EmptyState title={t('groups.empty')} />}
          columns={[
            { key: 'g', header: t('groups.col.group'), primary: true, cell: (g) => <Who name={<bdi dir="ltr">{g.code}</bdi>} sub={`${ar ? g.level.program.nameAr : g.level.program.nameEn} — ${ar ? g.level.nameAr : g.level.nameEn}`} /> },
            { key: 'm', header: t('groups.col.mode'), cell: (g) => <ModeChip mode={g.deliveryMode} label={t(`mode.${g.deliveryMode}`)} /> },
            { key: 'b', header: t('groups.col.branch'), cell: (g) => (ar ? g.branch.nameAr : g.branch.nameEn) },
            {
              key: 'i',
              header: t('groups.col.instructor'),
              cell: (g) => {
                const n = ar ? g.instructor?.instructorProfile?.nameAr : g.instructor?.instructorProfile?.nameEn;
                return n ? <Who avatar={<Avatar name={n} size={32} />} name={n} /> : <span className="text-subtle">{t('groups.noInstructor')}</span>;
              },
            },
            {
              key: 'o',
              header: t('groups.col.occupancy'),
              cell: (g) => (
                <div className="min-w-24">
                  <span className="num text-small">{g._count.enrollments} / {g.capacity}</span>
                  <Progress value={(g._count.enrollments / g.capacity) * 100} className="h-1.5 mt-1" tone={g._count.enrollments / g.capacity < 0.5 ? 'danger' : 'primary'} />
                </div>
              ),
            },
            { key: 'd', header: t('groups.col.start'), hideOnMobile: true, cell: (g) => formatDate(g.startDate, locale) },
            {
              key: 's',
              header: t('common.status'),
              cell: (g) =>
                g._count.waiting > 0 && g._count.enrollments >= g.capacity ? <Chip tone="warning">{t('status.fullWaiting', { count: g._count.waiting })}</Chip> : <StatusChip status={g.status} label={t(`status.${g.status}`)} />,
            },
          ]}
        />
        {next ? <div className="flex justify-center mt-4"><Button asChild variant="secondary"><A href={next}>{t('users.loadMore')}</A></Button></div> : null}
      </Card>
    </>
  );
}

export async function GroupNewPage({ ctx, locale, base }: { ctx: UserCtx; locale: string; base: string }) {
  const t = await getTranslations();
  const [options, settings] = await Promise.all([groupWizardOptions(ctx, locale), getSettings(ctx.db, ctx.academyId)]);
  return (
    <>
      <PageHeader title={t('groups.new')} actions={<A className="text-primary-600 font-medium" href={base}>{t('common.backToList')}</A>} />
      <Card><GroupWizard options={options} base={base} tz={settings['academy.timezone']} /></Card>
    </>
  );
}

export async function GroupDetailPage({ ctx, locale, base, id }: { ctx: UserCtx; locale: string; base: string; id: string }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const [g, settings] = await Promise.all([getGroup(ctx, id), getSettings(ctx.db, ctx.academyId)]);
  const tz = settings['academy.timezone'];
  const canAssign = can(ctx.user, 'groups', 'assign') && ctx.user.role !== 'RECEPTIONIST';
  const canStatus = can(ctx.user, 'groups', 'update');
  const instructors = canAssign ? (await groupWizardOptionsSafe(ctx, locale)) : [];
  const instructorName = ar ? g.instructor?.instructorProfile?.nameAr : g.instructor?.instructorProfile?.nameEn;
  const pattern = g.schedulePattern as { weekday: number; startTime: string; endTime: string }[];
  return (
    <>
      <PageHeader
        title={<bdi dir="ltr">{g.code}</bdi>}
        description={`${ar ? g.level.program.nameAr : g.level.program.nameEn} — ${ar ? g.level.nameAr : g.level.nameEn}`}
        actions={<A className="text-primary-600 font-medium" href={base}>{t('common.backToList')}</A>}
      />
      <GroupTabsNav user={ctx.user} base={base} id={g.id} active="overview" />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_2fr]">
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader title={t('groups.detail.info')} action={<StatusChip status={g.status} label={t(`status.${g.status}`)} />} />
            <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2.5 text-small">
              <dt className="text-muted">{t('groups.col.mode')}</dt><dd><ModeChip mode={g.deliveryMode} label={t(`mode.${g.deliveryMode}`)} /></dd>
              <dt className="text-muted">{t('groups.col.branch')}</dt><dd>{ar ? g.branch.nameAr : g.branch.nameEn}</dd>
              <dt className="text-muted">{t('groups.col.instructor')}</dt><dd>{instructorName ?? <span className="text-subtle">{t('groups.noInstructor')}</span>}</dd>
              <dt className="text-muted">{t('groups.col.occupancy')}</dt><dd className="num">{t('groups.detail.enrolled', { count: g._count.enrollments, capacity: g.capacity })}</dd>
              {g.defaultRoom ? <><dt className="text-muted">{t('groups.detail.room')}</dt><dd>{ar ? g.defaultRoom.name : (g.defaultRoom.nameEn ?? g.defaultRoom.name)}</dd></> : null}
              <dt className="text-muted">{t('groups.detail.schedule')}</dt>
              <dd>{pattern.map((p) => <span key={p.weekday} className="block">{t(`groups.weekdays.${p.weekday}`)} <bdi dir="ltr">{p.startTime}–{p.endTime}</bdi></span>)}</dd>
              <dt className="text-muted">{t('groups.col.start')}</dt>
              <dd>{t('groups.detail.dates', { start: formatDate(g.startDate, locale), end: g.endDate ? formatDate(g.endDate, locale) : '—' })}</dd>
            </dl>
          </Card>
          {canAssign ? <Card><CardHeader title={t('groups.detail.assign')} /><AssignInstructorForm groupId={g.id} current={g.instructorId} instructors={instructors} /></Card> : null}
          {canStatus ? <Card><CardHeader title={t('groups.detail.status')} /><GroupStatusControls groupId={g.id} status={g.status} /></Card> : null}
        </div>
        <Card>
          <CardHeader title={t('groups.detail.sessions')} sub={String(g.sessions.length)} />
          {g.sessions.length === 0 ? <EmptyState title={t('groups.detail.noSessions')} /> : (
            <ol className="flex flex-col">
              {g.sessions.map((s) => (
                <li key={s.id} className="flex items-center gap-3 py-2.5 border-b border-border last:border-0">
                  <div className="w-[62px] text-center bg-surface-2 border border-border rounded-[10px] py-1.5 font-bold leading-[18px] num shrink-0">
                    {formatTime(s.startAt, locale, tz)}
                    <small className="block font-medium text-muted text-[11px]">{formatDate(s.startAt, locale, { day: 'numeric', month: 'short' }, tz)}</small>
                  </div>
                  <div className="flex-1 min-w-0">
                    <b className="block font-semibold truncate">{s.index}. {s.sessionPlan ? (ar ? s.sessionPlan.titleAr : s.sessionPlan.titleEn) : ''}</b>
                    <span className="text-caption text-muted">{formatDate(s.startAt, locale, { weekday: 'long' }, tz)}{s.room ? ` · ${ar ? s.room.name : (s.room.nameEn ?? s.room.name)}` : ''}</span>
                  </div>
                  <StatusChip status={s.status} label={t(`status.${s.status}`)} />
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </>
  );
}

async function groupWizardOptionsSafe(ctx: UserCtx, locale: string) {
  const ar = locale === 'ar';
  const rows = await ctx.db.user.findMany({
    where: { academyId: ctx.academyId, role: 'INSTRUCTOR', isActive: true, deletedAt: null, ...(ctx.user.role === 'HEAD_INSTRUCTOR' && !ctx.user.supervisesAll ? { instructorProfile: { OR: [{ supervisorId: ctx.user.id }, { supervisorId: null }] } } : {}) },
    include: { instructorProfile: true },
    take: 500,
  });
  return rows.map((u) => ({ id: u.id, label: (ar ? u.instructorProfile?.nameAr : u.instructorProfile?.nameEn) ?? u.email ?? u.id }));
}
