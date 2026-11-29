import { getTranslations } from 'next-intl/server';
import { Layers, Plus } from 'lucide-react';
import { Card, CardHeader, PageHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { formatMoney } from '@/lib/format';
import { getProgram, listPrograms } from '@/server/services/programs';
import type { UserCtx } from '@/server/ctx';
import { AddLevelButton, ProgramForm } from './program-form';
import { LevelEditor, type LevelData } from './level-editor';
import { A } from '@/components/ui/a';

const isCommercial = (ctx: UserCtx) => ctx.user.role === 'ADMIN' || ctx.user.role === 'MANAGER';

export async function ProgramsListPage({ ctx, locale, base }: { ctx: UserCtx; locale: string; base: string }) {
  const t = await getTranslations();
  const programs = await listPrograms(ctx);
  const ar = locale === 'ar';
  return (
    <>
      <PageHeader title={t('programs.title')} description={t('programs.subtitle')} actions={isCommercial(ctx) ? <Button asChild><A href={`${base}/new`}><Plus />{t('programs.new')}</A></Button> : null} />
      {programs.length === 0 ? <Card><EmptyState title={t('common.noData')} /></Card> : null}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {programs.map((p) => (
          <A key={p.id} href={`${base}/${p.id}`} className="block">
            <Card className={`h-full hover:border-primary-200 transition-colors ${p.isActive ? '' : 'opacity-60'}`}>
              <div className="flex items-start gap-3">
                <span className="size-10 rounded-[11px] grid place-items-center bg-primary-50 text-primary-600"><Layers className="size-5" /></span>
                <div className="flex-1 min-w-0">
                  <bdi dir="ltr" className="text-caption font-semibold text-primary-600">{p.code}</bdi>
                  <h3 className="text-h3 font-semibold truncate">{ar ? p.nameAr : p.nameEn}</h3>
                  <p className="text-caption text-muted">{t('programs.levelsCount', { count: p.levels.length })}</p>
                </div>
                {!p.isActive ? <Chip tone="gray">{t('common.inactive')}</Chip> : null}
              </div>
              <ul className="mt-3 flex flex-col gap-1">
                {p.levels.map((l) => (
                  <li key={l.id} className="flex justify-between text-small">
                    <span>{ar ? l.nameAr : l.nameEn}</span>
                    <span className="num text-muted">{formatMoney(l.price, locale)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </A>
        ))}
      </div>
    </>
  );
}

export async function ProgramNewPage({ locale, base }: { locale: string; base: string }) {
  const t = await getTranslations();
  void locale;
  return (
    <>
      <PageHeader title={t('programs.new')} actions={<A className="text-primary-600 font-medium" href={base}>{t('common.backToList')}</A>} />
      <Card className="max-w-3xl"><ProgramForm program={{ isActive: true }} base={base} /></Card>
    </>
  );
}

export async function ProgramDetailPage({ ctx, locale, base, id }: { ctx: UserCtx; locale: string; base: string; id: string }) {
  const t = await getTranslations();
  const p = await getProgram(ctx, id);
  const ar = locale === 'ar';
  const commercial = isCommercial(ctx);
  const allLevels = (await listPrograms(ctx)).flatMap((pp) => pp.levels.map((l) => ({ id: l.id, label: `${pp.code} · ${ar ? l.nameAr : l.nameEn}` })));
  return (
    <>
      <PageHeader title={ar ? p.nameAr : p.nameEn} description={p.code} actions={<A className="text-primary-600 font-medium" href={base}>{t('common.backToList')}</A>} />
      {!commercial ? <Card className="mb-4 bg-info-bg border-info-bg"><p className="text-info font-medium">{t('programs.headNote')}</p></Card> : null}
      {commercial ? <Card className="mb-4"><CardHeader title={t('programs.edit')} /><ProgramForm program={p} base={base} /></Card> : null}
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-h2 font-semibold">{t('programs.levels')}</h2>
        {commercial ? <AddLevelButton programId={p.id} /> : null}
      </div>
      <div className="flex flex-col gap-4">
        {p.levels.map((l) => {
          const brief = l.briefs[0];
          const data: LevelData = {
            id: l.id, programId: p.id, order: l.order, nameAr: l.nameAr, nameEn: l.nameEn, price: l.price, defaultCapacity: l.defaultCapacity, isActive: l.isActive,
            durationWeeks: l.durationWeeks, sessionsCount: l.sessionsCount, minAttendancePercent: l.minAttendancePercent, minFinalGradePercent: l.minFinalGradePercent,
            requiresFinalProject: l.requiresFinalProject, absenceLimitPercent: l.absenceLimitPercent, gradeScheme: l.gradeScheme as LevelData['gradeScheme'],
            sessionPlans: l.sessionPlans.map((s) => ({ id: s.id, titleAr: s.titleAr, titleEn: s.titleEn, durationMinutes: s.durationMinutes })),
            prerequisites: l.prerequisites.map((x) => ({ requiredLevelId: x.requiredLevelId, allowPlacementTestBypass: x.allowPlacementTestBypass })),
            brief: brief ? { titleAr: brief.titleAr, titleEn: brief.titleEn, description: brief.description, deadlineOffsetDays: brief.deadlineOffsetDays, rubric: { name: brief.rubric.name, passPercent: brief.rubric.passPercent, criteria: brief.rubric.criteria.map((c) => ({ nameAr: c.nameAr, nameEn: c.nameEn, maxScore: c.maxScore, weight: c.weight })) } } : null,
            groupsCount: l._count.groups,
          };
          return (
            <Card key={l.id}>
              <CardHeader
                title={<span className="flex items-center gap-2">{ar ? l.nameAr : l.nameEn}{!l.isActive ? <Chip tone="gray">{t('common.inactive')}</Chip> : null}</span>}
                sub={`${formatMoney(l.price, locale)} · ${t('programs.groupsCount', { count: l._count.groups })}`}
              />
              <LevelEditor level={data} allLevels={allLevels} commercial={commercial} />
            </Card>
          );
        })}
      </div>
    </>
  );
}
