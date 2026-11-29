import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { FileText, Link2, Video, Presentation, Film } from 'lucide-react';
import type { UserCtx } from '@/server/ctx';
import { can, hasModule } from '@/server/auth/permissions';
import { scopeWhere } from '@/server/auth/scope';
import { getGroup } from '@/server/services/groups';
import { listGroupContent } from '@/server/services/content';
import { assignmentSubmissions } from '@/server/services/assessments';
import { gradebook, type SchemeComponent } from '@/server/services/grades';
import { groupFinalProjects } from '@/server/services/final-projects';
import { getSettings } from '@/server/settings';
import { maxUploadBytes, signTenantUrl } from '@/server/storage/storage';
import { Card, CardHeader, PageHeader } from '@/components/ui/card';
import { StatusChip, Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { LinkTabs } from '@/components/ui/tabs';
import { A } from '@/components/ui/a';
import { formatDate, formatTime } from '@/lib/format';
import {
  AmendGradeButton, AssignmentForm, ContentForm, EssayGrader, EvaluateForm, ExamBuilder, GradeSubmissionForm, OpenContentButton, OpenThreadButton, PublishButton, SubmitBatchButton, SubmitContentButton,
} from './forms';

export const GROUP_TABS = ['content', 'assignments', 'exams', 'grades', 'final'] as const;
export type GroupTab = (typeof GROUP_TABS)[number];

const TAB_MODULE = { content: 'content', assignments: 'assessments', exams: 'assessments', grades: 'grades', final: 'finalProjects' } as const;

export function allowedTabs(user: UserCtx['user']): GroupTab[] {
  return GROUP_TABS.filter((t) => hasModule(user, TAB_MODULE[t]) && can(user, TAB_MODULE[t], 'view'));
}

export async function GroupTabsNav({ user, base, id, active }: { user: UserCtx['user']; base: string; id: string; active: 'overview' | GroupTab }) {
  const t = await getTranslations('acad.tabs');
  const tabs = allowedTabs(user);
  if (!tabs.length) return null;
  return <LinkTabs active={active} items={[{ key: 'overview', href: `${base}/${id}`, label: t('overview') }, ...tabs.map((k) => ({ key: k, href: `${base}/${id}/${k}`, label: t(k) }))]} />;
}

export const TYPE_ICON = { FILE: FileText, SLIDES: Presentation, VIDEO: Video, LINK: Link2, RECORDING: Film } as const;
const mb = () => Math.floor(maxUploadBytes() / 1024 / 1024);
const compLabel = (c: SchemeComponent, ar: boolean) => `${ar ? c.nameAr : c.nameEn} (${c.weight}%)`;

export async function GroupAcademicPage({ ctx, locale, base, id, tab, sp }: { ctx: UserCtx; locale: string; base: string; id: string; tab: string; sp: Record<string, string | undefined> }) {
  if (!(GROUP_TABS as readonly string[]).includes(tab) || !allowedTabs(ctx.user).includes(tab as GroupTab)) notFound();
  const t = await getTranslations();
  const ar = locale === 'ar';
  const g = await getGroup(ctx, id);
  const tz = (await getSettings(ctx.db, ctx.academyId))['academy.timezone'];
  const scheme = g.gradeSchemeSnapshot as unknown as SchemeComponent[];
  const header = (
    <>
      <PageHeader title={<bdi dir="ltr">{g.code}</bdi>} description={`${ar ? g.level.program.nameAr : g.level.program.nameEn} — ${ar ? g.level.nameAr : g.level.nameEn}`} actions={<A className="text-primary-600 font-medium" href={base}>{t('common.backToList')}</A>} />
      <GroupTabsNav user={ctx.user} base={base} id={id} active={tab as GroupTab} />
    </>
  );
  const when = (d: Date) => `${formatDate(d, locale, { day: 'numeric', month: 'short' }, tz)} ${formatTime(d, locale, tz)}`;

  if (tab === 'content') {
    const [items, plans] = await Promise.all([listGroupContent(ctx, id), ctx.db.sessionPlan.findMany({ where: { levelId: g.levelId }, orderBy: { order: 'asc' }, take: 200 })]);
    const canCreate = can(ctx.user, 'content', 'create') && ctx.user.role === 'INSTRUCTOR';
    return (
      <>
        {header}
        <Card>
          <CardHeader title={t('acad.content.title')} sub={String(items.length)} action={canCreate ? <div className="flex flex-wrap gap-2"><OpenThreadButton kind="group" targetId={id} base={base.replace(/\/groups$/, '/messages')} label={t('acad.msg.groupThread')} /><ContentForm groupId={id} maxMb={mb()} plans={plans.map((p) => ({ id: p.id, label: `${p.order}. ${ar ? p.titleAr : p.titleEn}` }))} /></div> : null} />
          {items.length === 0 ? <EmptyState title={t('acad.content.empty')} /> : (
            <ul className="flex flex-col">
              {items.map((c) => {
                const Icon = TYPE_ICON[c.type];
                return (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 py-3 border-b border-border last:border-0">
                    <span className="size-9 rounded-md bg-primary-50 text-primary-600 grid place-items-center shrink-0"><Icon className="size-[18px]" /></span>
                    <div className="flex-1 min-w-48">
                      <b className="block font-semibold">{c.title}</b>
                      <span className="text-caption text-muted">
                        {t(`acad.content.types.${c.type}`)} · {c.sessionPlan ? `${c.sessionPlan.order}. ${ar ? c.sessionPlan.titleAr : c.sessionPlan.titleEn}` : t('acad.content.noSession')} · {t(`acad.content.modes.${c.releaseMode}`)}
                        {c.status === 'APPROVED' && c.releaseAt && c.releaseAt > new Date() ? ` · ${t('acad.content.releasesAt', { date: when(c.releaseAt) })}` : ''}
                      </span>
                      {c.status === 'REJECTED' && c.reviewComment ? <p className="text-caption text-danger mt-0.5">{t('acad.content.rejectedNote', { comment: c.reviewComment })}</p> : null}
                    </div>
                    <StatusChip status={c.status} label={t(`status.${c.status}`)} />
                    {(c.fileKey || c.url) ? <OpenContentButton id={c.id} url={c.url} hasFile={Boolean(c.fileKey)} label={t('acad.content.open')} /> : null}
                    {canCreate && (c.status === 'DRAFT' || c.status === 'REJECTED') ? <SubmitContentButton id={c.id} /> : null}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </>
    );
  }

  if (tab === 'assignments') {
    const canEdit = can(ctx.user, 'assessments', 'create') && ctx.user.role === 'INSTRUCTOR';
    const canGrade = can(ctx.user, 'assessments', 'grade');
    const list = await ctx.db.assignment.findMany({ where: { AND: [scopeWhere(ctx.user, 'assessments', 'assignment'), { groupId: id }] }, include: { _count: { select: { submissions: true } } }, orderBy: { dueAt: 'desc' }, take: 200 });
    const sel = sp.a ? await assignmentSubmissions(ctx, sp.a) : null;
    const fileLinks = sel ? await Promise.all(sel.submissions.flatMap((s) => (s.files as { key: string; name: string }[]).map(async (f) => [f.key, await signTenantUrl(ctx.academyId, f.key, f.name)] as const))) : [];
    const urlOf = new Map(fileLinks);
    return (
      <>
        {header}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_1.4fr]">
          <Card>
            <CardHeader title={t('acad.asg.title')} sub={String(list.length)} action={canEdit ? <AssignmentForm groupId={id} components={scheme.filter((c) => c.type === 'ASSIGNMENTS' || c.type === 'PARTICIPATION').map((c) => ({ key: c.key, label: compLabel(c, ar) }))} /> : null} />
            {list.length === 0 ? <EmptyState title={t('acad.asg.empty')} /> : (
              <ul className="flex flex-col">
                {list.map((a) => (
                  <li key={a.id} className={`flex flex-wrap items-center gap-3 py-3 border-b border-border last:border-0 ${sp.a === a.id ? 'bg-primary-50 -mx-2 px-2 rounded-md' : ''}`}>
                    <div className="flex-1 min-w-40">
                      <A href={`${base}/${id}/assignments?a=${a.id}`} className="block font-semibold hover:text-primary-600">{a.title}</A>
                      <span className="text-caption text-muted">{t('acad.asg.due')}: {when(a.dueAt)} · {t('acad.asg.submissionsCount', { count: a._count.submissions })}</span>
                    </div>
                    <StatusChip status={a.status} label={t(`status.${a.status}`)} />
                    {canEdit && a.status === 'DRAFT' ? <PublishButton kind="assignment" id={a.id} /> : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {sel ? (
            <Card>
              <CardHeader title={sel.title} sub={t('acad.asg.submissions')} />
              <p className="text-small text-muted whitespace-pre-wrap mb-3">{sel.instructions}</p>
              {sel.submissions.length === 0 ? <EmptyState title={t('acad.asg.noSubmissions')} /> : (
                <ul className="flex flex-col gap-3">
                  {sel.submissions.map((s) => (
                    <li key={s.id} className="border border-border rounded-md p-3 flex flex-col gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <b className="font-semibold flex-1">{ar ? s.student.nameAr : s.student.nameEn}</b>
                        {s.isLate ? <Chip tone="warning">{t('acad.asg.late')}</Chip> : null}
                        <span className="text-caption text-muted">{when(s.submittedAt)}</span>
                      </div>
                      {s.text ? <p className="text-small whitespace-pre-wrap bg-surface-2 rounded-md p-2">{s.text}</p> : null}
                      {s.link ? <a href={s.link} target="_blank" rel="noopener noreferrer" className="text-primary-600 text-small break-all" dir="ltr">{s.link}</a> : null}
                      {(s.files as { key: string; name: string }[]).map((f) => <a key={f.key} href={urlOf.get(f.key)} target="_blank" rel="noopener noreferrer" className="text-primary-600 text-small">{f.name}</a>)}
                      {canGrade ? <GradeSubmissionForm submissionId={s.id} maxScore={sel.maxScore} score={s.score} feedback={s.feedback} /> : s.score != null ? <span className="num">{s.score} / {sel.maxScore}</span> : null}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ) : null}
        </div>
      </>
    );
  }

  if (tab === 'exams') {
    const canEdit = can(ctx.user, 'assessments', 'create') && ctx.user.role === 'INSTRUCTOR';
    const canGrade = can(ctx.user, 'assessments', 'grade');
    const exams = await ctx.db.exam.findMany({ where: { AND: [scopeWhere(ctx.user, 'assessments', 'exam'), { groupId: id }] }, include: { _count: { select: { examAttempts: true, questions: true } } }, orderBy: { opensAt: 'desc' }, take: 100 });
    const queue = canGrade
      ? await ctx.db.examAttempt.findMany({ where: { status: 'SUBMITTED', exam: { AND: [scopeWhere(ctx.user, 'assessments', 'exam'), { groupId: id }] } }, include: { student: { select: { nameAr: true, nameEn: true } }, exam: { include: { questions: { where: { type: 'ESSAY' } } } }, answers: true }, take: 50 })
      : [];
    return (
      <>
        {header}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Card>
            <CardHeader title={t('acad.exam.title')} sub={String(exams.length)} action={canEdit ? <ExamBuilder groupId={id} components={scheme.filter((c) => c.type === 'EXAMS').map((c) => ({ key: c.key, label: compLabel(c, ar) }))} /> : null} />
            {exams.length === 0 ? <EmptyState title={t('acad.exam.empty')} /> : (
              <ul className="flex flex-col">
                {exams.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-3 py-3 border-b border-border last:border-0">
                    <div className="flex-1 min-w-40">
                      <b className="block font-semibold">{e.title}</b>
                      <span className="text-caption text-muted">{when(e.opensAt)} → {when(e.closesAt)} · {t('acad.exam.minutes', { n: e.durationMinutes })} · {e._count.questions} {t('acad.exam.questions')} · {e._count.examAttempts}</span>
                    </div>
                    <StatusChip status={e.status} label={t(`status.${e.status}`)} />
                    {canEdit && e.status === 'DRAFT' ? <PublishButton kind="exam" id={e.id} /> : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {canGrade ? (
            <Card>
              <CardHeader title={t('acad.exam.essayQueue')} sub={String(queue.length)} />
              {queue.length === 0 ? <EmptyState title={t('acad.appr.empty')} /> : queue.map((a) => (
                <details key={a.id} className="border-b border-border last:border-0 py-2">
                  <summary className="cursor-pointer font-semibold">{ar ? a.student.nameAr : a.student.nameEn} · {a.exam.title}</summary>
                  <div className="pt-3">
                    <EssayGrader attemptId={a.id} items={a.exam.questions.map((q) => ({ q, ans: a.answers.find((x) => x.questionId === q.id) })).filter((x) => x.ans).map(({ q, ans }) => ({ answerId: ans!.id, question: q.text, answer: typeof ans!.value === 'string' ? ans!.value : '', max: q.points }))} />
                  </div>
                </details>
              ))}
            </Card>
          ) : null}
        </div>
      </>
    );
  }

  if (tab === 'grades') {
    const gb = await gradebook(ctx, id);
    const isInstructor = ctx.user.role === 'INSTRUCTOR' && can(ctx.user, 'grades', 'submit');
    const isAdmin = ctx.user.role === 'ADMIN' && can(ctx.user, 'grades', 'update');
    const returned = gb.batches.filter((b) => b.status === 'RETURNED' && b.headComment);
    const tone = (s: string) => (s === 'APPROVED' ? 'text-success' : s === 'SUBMITTED' ? 'text-info' : s === 'RETURNED' ? 'text-danger' : 'text-muted');
    return (
      <>
        {header}
        {isInstructor && returned.length ? (
          <Card className="mb-4 border-danger/40">
            {returned.slice(0, 5).map((b) => <p key={b.id} className="text-small text-danger">{b.title}: {t('acad.gb.returned', { comment: b.headComment ?? '' })}</p>)}
          </Card>
        ) : null}
        <Card>
          <CardHeader title={t('acad.gb.title')} sub={t('acad.gb.legend')} />
          {gb.rows.length === 0 ? <EmptyState title={t('acad.gb.empty')} /> : (
            <div tabIndex={0} className="overflow-x-auto -mx-5 px-5 focus-visible:outline-2 focus-visible:outline-primary-500">
              <table className="w-full text-small min-w-[560px]">
                <thead>
                  <tr className="text-muted text-start border-b border-border">
                    <th className="text-start font-medium py-2 pe-3">{t('acad.gb.student')}</th>
                    {gb.items.map((it) => {
                      const k = `${it.sourceType}:${it.sourceId}`;
                      const hasDraft = gb.rows.some((r) => ['DRAFT', 'RETURNED'].includes(r.cells[k]?.status ?? ''));
                      return (
                        <th key={k} className="text-start font-medium py-2 pe-3 align-bottom">
                          <span className="block">{it.sourceType === 'FINAL_PROJECT' ? t('acad.gb.finalProject') : it.title}</span>
                          {isInstructor && hasDraft && it.sourceType !== 'FINAL_PROJECT' ? <SubmitBatchButton groupId={id} sourceType={it.sourceType} sourceId={it.sourceId} title={it.title} /> : null}
                        </th>
                      );
                    })}
                    {scheme.some((c) => c.type === 'ATTENDANCE') ? <th className="text-start font-medium py-2 pe-3">{t('acad.gb.attendance')}</th> : null}
                    <th className="text-start font-medium py-2">{t('acad.gb.total')}</th>
                  </tr>
                </thead>
                <tbody>
                  {gb.rows.map((r) => {
                    const attKey = scheme.find((c) => c.type === 'ATTENDANCE')?.key;
                    return (
                      <tr key={r.studentId} className="border-b border-border last:border-0">
                        <td className="py-2 pe-3 font-medium">{ar ? r.name.ar : r.name.en}</td>
                        {gb.items.map((it) => {
                          const c = r.cells[`${it.sourceType}:${it.sourceId}`];
                          return (
                            <td key={it.sourceId} className={`py-2 pe-3 num ${c ? tone(c.status) : 'text-subtle'}`} title={c ? t(`status.${c.status}`) : undefined}>
                              {c ? (isAdmin && c.status === 'APPROVED' ? <AmendGradeButton entryId={c.id} version={c.version} score={c.score} /> : c.score) : '—'}
                              {c?.amended ? <sup className="ms-0.5 text-warning" title={t('acad.gb.amended')}>*</sup> : null}
                            </td>
                          );
                        })}
                        {attKey ? <td className="py-2 pe-3 num">{r.total.components[attKey] != null ? Math.round(r.total.components[attKey]!) : '—'}</td> : null}
                        <td className="py-2 num font-bold">{r.total.total ?? '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </>
    );
  }

  // final projects
  const subs = await groupFinalProjects(ctx, id);
  const canGrade = can(ctx.user, 'finalProjects', 'grade');
  return (
    <>
      {header}
      <Card>
        <CardHeader title={t('acad.tabs.final')} sub={String(subs.length)} />
        {subs.length === 0 ? <EmptyState title={t('acad.fp.empty')} /> : (
          <ul className="flex flex-col gap-3">
            {subs.map((s) => {
              const ev = s.evaluations[0];
              return (
                <li key={s.id} className="border border-border rounded-md p-3 flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="font-semibold flex-1">{ar ? s.student.nameAr : s.student.nameEn}</b>
                    <span className="text-caption text-muted">{t('acad.fp.version', { n: s.version })}{s.submittedAt ? ` · ${when(s.submittedAt)}` : ''}</span>
                    <StatusChip status={s.status} label={t(`status.${s.status}`)} />
                  </div>
                  {s.link ? <a href={s.link} target="_blank" rel="noopener noreferrer" className="text-primary-600 text-small break-all" dir="ltr">{s.link}</a> : null}
                  {s.notes ? <p className="text-small text-muted whitespace-pre-wrap">{s.notes}</p> : null}
                  {ev ? <p className="text-small">{t('acad.fp.result')}: <b className="num">{ev.totalPercent}%</b> · {ev.passed ? t('acad.fp.passed') : t('acad.fp.failed')}{ev.headComment ? ` · ${ev.headComment}` : ''}</p> : null}
                  {canGrade && s.status === 'SUBMITTED' ? <EvaluateForm submissionId={s.id} criteria={s.brief.rubric.criteria.map((c) => ({ id: c.id, label: ar ? c.nameAr : c.nameEn, max: c.maxScore, weight: c.weight }))} /> : null}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
