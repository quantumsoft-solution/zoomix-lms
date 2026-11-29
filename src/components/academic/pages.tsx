import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { BookOpen, Clock, Flag } from 'lucide-react';
import type { UserCtx } from '@/server/ctx';
import { scopeWhere } from '@/server/auth/scope';
import { contentProgress, listGroupContent, pendingContent } from '@/server/services/content';
import { myGrades, pendingBatches } from '@/server/services/grades';
import { getAttempt, myAssessments } from '@/server/services/assessments';
import { myFinalProjects, pendingFinalProjects } from '@/server/services/final-projects';
import { messageableInstructors, myThreads, threadMessages } from '@/server/services/messaging';
import { getSettings } from '@/server/settings';
import { maxUploadBytes } from '@/server/storage/storage';
import { Card, CardHeader, PageHeader } from '@/components/ui/card';
import { Chip, StatusChip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { Progress } from '@/components/ui/progress';
import { A } from '@/components/ui/a';
import { formatDate, formatTime } from '@/lib/format';
import { ApproveAllContent, DecisionControls, FinalProjectForm, MessageComposer, OpenContentButton, OpenThreadButton, StartExamButton, StudentSubmitForm } from './forms';
import { ExamPlayer } from './exam-player';
import { TYPE_ICON } from './group-tabs';

const mb = () => Math.floor(maxUploadBytes() / 1024 / 1024);
async function tzOf(ctx: UserCtx) {
  return (await getSettings(ctx.db, ctx.academyId))['academy.timezone'];
}
const whenFmt = (locale: string, tz: string) => (d: Date) => `${formatDate(d, locale, { day: 'numeric', month: 'short' }, tz)} ${formatTime(d, locale, tz)}`;

/* ───────────── Head: approvals inbox (J-H1) ───────────── */

export async function ApprovalsPage({ ctx, locale }: { ctx: UserCtx; locale: string }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const [content, batches, fps] = await Promise.all([pendingContent(ctx), pendingBatches(ctx), pendingFinalProjects(ctx)]);
  const when = whenFmt(locale, await tzOf(ctx));
  const total = content.length + batches.length + fps.length;
  return (
    <>
      <PageHeader title={t('acad.appr.title')} description={t('acad.appr.sub')} />
      {total === 0 ? <Card><EmptyState title={t('acad.appr.empty')} /></Card> : null}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {content.length ? (
          <Card>
            <CardHeader title={t('acad.appr.content')} sub={String(content.length)} action={<ApproveAllContent ids={content.map((c) => c.id)} />} />
            <ul className="flex flex-col">
              {content.map((c) => {
                const Icon = TYPE_ICON[c.type];
                return (
                  <li key={c.id} className="py-3 border-b border-border last:border-0">
                    <div className="flex items-center gap-3">
                      <span className="size-9 rounded-md bg-primary-50 text-primary-600 grid place-items-center shrink-0"><Icon className="size-[18px]" /></span>
                      <div className="flex-1 min-w-0">
                        <b className="block font-semibold truncate">{c.title}</b>
                        <span className="text-caption text-muted"><bdi dir="ltr">{c.group.code}</bdi>{c.sessionPlan ? ` · ${c.sessionPlan.order}. ${ar ? c.sessionPlan.titleAr : c.sessionPlan.titleEn}` : ''}{c.submittedAt ? ` · ${when(c.submittedAt)}` : ''}</span>
                      </div>
                      {c.fileKey || c.url ? <OpenContentButton id={c.id} url={c.url} hasFile={Boolean(c.fileKey)} label={t('acad.appr.preview')} /> : null}
                    </div>
                    <DecisionControls kind="content" id={c.id} />
                  </li>
                );
              })}
            </ul>
          </Card>
        ) : null}
        {batches.length ? (
          <Card>
            <CardHeader title={t('acad.appr.grades')} sub={String(batches.length)} />
            <ul className="flex flex-col">
              {batches.map((b) => {
                const avg = b.entries.length ? Math.round(b.entries.reduce((s, e) => s + e.scorePercent, 0) / b.entries.length) : 0;
                return (
                  <li key={b.id} className="py-3 border-b border-border last:border-0">
                    <b className="block font-semibold">{b.title}</b>
                    <span className="text-caption text-muted"><bdi dir="ltr">{b.group.code}</bdi> · {t('acad.appr.entries', { count: b.entries.length })} · {t('acad.appr.avg', { avg })}</span>
                    <details className="mt-1">
                      <summary className="cursor-pointer text-small text-primary-600">{t('acad.appr.scores')}</summary>
                      <ul className="text-small mt-1">{b.entries.map((e, i) => <li key={i} className="flex justify-between py-0.5"><span>{ar ? e.student.nameAr : e.student.nameEn}</span><span className="num">{e.scorePercent}</span></li>)}</ul>
                    </details>
                    <DecisionControls kind="batch" id={b.id} />
                  </li>
                );
              })}
            </ul>
          </Card>
        ) : null}
        {fps.length ? (
          <Card>
            <CardHeader title={t('acad.appr.fp')} sub={String(fps.length)} />
            <ul className="flex flex-col">
              {fps.map((s) => {
                const ev = s.evaluations[0];
                const scores = (ev?.scores ?? {}) as Record<string, number>;
                return (
                  <li key={s.id} className="py-3 border-b border-border last:border-0">
                    <div className="flex items-center gap-2">
                      <b className="font-semibold flex-1">{ar ? s.student.nameAr : s.student.nameEn}</b>
                      {ev ? <Chip tone={ev.passed ? 'success' : 'danger'}><span className="num">{ev.totalPercent}%</span></Chip> : null}
                    </div>
                    <span className="text-caption text-muted"><bdi dir="ltr">{s.group.code}</bdi> · {t('acad.fp.version', { n: s.version })}</span>
                    {s.link ? <a href={s.link} target="_blank" rel="noopener noreferrer" className="block text-primary-600 text-small break-all" dir="ltr">{s.link}</a> : null}
                    <ul className="text-small mt-1">{s.brief.rubric.criteria.map((c) => <li key={c.id} className="flex justify-between py-0.5"><span>{ar ? c.nameAr : c.nameEn}</span><span className="num">{scores[c.id] ?? '—'} / {c.maxScore}</span></li>)}</ul>
                    {ev?.comments ? <p className="text-caption text-muted mt-1">{ev.comments}</p> : null}
                    <DecisionControls kind="fp" id={s.id} />
                  </li>
                );
              })}
            </ul>
          </Card>
        ) : null}
      </div>
    </>
  );
}

/* ───────────── Student portal ───────────── */

export async function StudentCoursesPage({ ctx, locale, base }: { ctx: UserCtx; locale: string; base: string }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const enr = await ctx.db.enrollment.findMany({ where: { studentId: ctx.user.studentId ?? '__none__', status: { in: ['ACTIVE', 'COMPLETED'] } }, include: { group: { include: { level: { include: { program: true } } } } }, take: 20 });
  const progress = await Promise.all(enr.map((e) => contentProgress(ctx, e.groupId)));
  return (
    <>
      <PageHeader title={t('acad.student.courses')} />
      {enr.length === 0 ? <Card><EmptyState title={t('acad.student.coursesEmpty')} /></Card> : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {enr.map((e, i) => (
            <Card key={e.id} className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <span className="size-10 rounded-md bg-primary-50 text-primary-600 grid place-items-center"><BookOpen className="size-5" /></span>
                <div className="min-w-0">
                  <b className="block font-semibold truncate">{ar ? e.group.level.program.nameAr : e.group.level.program.nameEn}</b>
                  <span className="text-caption text-muted">{ar ? e.group.level.nameAr : e.group.level.nameEn} · <bdi dir="ltr">{e.group.code}</bdi></span>
                </div>
              </div>
              <Progress value={progress[i].ratio * 100} />
              <span className="text-caption text-muted">{t('acad.content.progress', { viewed: progress[i].viewed, total: progress[i].total })}</span>
              <A href={`${base}/courses/${e.groupId}`} className="text-primary-600 font-medium">{t('acad.student.openCourse')}</A>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

export async function StudentCoursePage({ ctx, locale, base, groupId }: { ctx: UserCtx; locale: string; base: string; groupId: string }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const e = await ctx.db.enrollment.findFirst({ where: { studentId: ctx.user.studentId ?? '__none__', groupId }, include: { group: { include: { level: { include: { program: true } } } } } });
  if (!e) notFound();
  const items = await listGroupContent(ctx, groupId);
  const viewed = items.filter((i) => Array.isArray(i.views) && i.views.length > 0).length;
  return (
    <>
      <PageHeader title={ar ? e.group.level.program.nameAr : e.group.level.program.nameEn} description={`${ar ? e.group.level.nameAr : e.group.level.nameEn} · ${e.group.code}`} actions={<A className="text-primary-600 font-medium" href={`${base}/courses`}>{t('common.backToList')}</A>} />
      <Card>
        <CardHeader title={t('acad.content.title')} sub={t('acad.content.progress', { viewed, total: items.length })} />
        {items.length === 0 ? <EmptyState title={t('acad.content.empty')} /> : (
          <ul className="flex flex-col">
            {items.map((c) => {
              const Icon = TYPE_ICON[c.type];
              const seen = Array.isArray(c.views) && c.views.length > 0;
              return (
                <li key={c.id} className="flex flex-wrap items-center gap-3 py-3 border-b border-border last:border-0">
                  <span className="size-9 rounded-md bg-primary-50 text-primary-600 grid place-items-center shrink-0"><Icon className="size-[18px]" /></span>
                  <div className="flex-1 min-w-40">
                    <b className="block font-semibold">{c.title}</b>
                    <span className="text-caption text-muted">{c.sessionPlan ? `${c.sessionPlan.order}. ${ar ? c.sessionPlan.titleAr : c.sessionPlan.titleEn}` : t(`acad.content.types.${c.type}`)}</span>
                  </div>
                  {seen ? <Chip tone="success">{t('acad.content.viewed')}</Chip> : null}
                  <OpenContentButton id={c.id} url={c.url} hasFile={Boolean(c.fileKey)} label={t('acad.content.open')} />
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}

export async function StudentAssessmentsPage({ ctx, locale, base }: { ctx: UserCtx; locale: string; base: string }) {
  const t = await getTranslations();
  const { assignments, exams } = await myAssessments(ctx);
  const when = whenFmt(locale, await tzOf(ctx));
  const now = new Date();
  return (
    <>
      <PageHeader title={t('nav.assignments')} />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title={t('acad.student.assignments')} sub={String(assignments.length)} />
          {assignments.length === 0 ? <EmptyState title={t('acad.asg.empty')} /> : (
            <ul className="flex flex-col">
              {assignments.map((a) => {
                const state = a.approvedPercent != null ? <Chip tone="success"><span className="num">{Math.round(a.approvedPercent)}%</span></Chip>
                  : a.mine?.gradedAt ? <Chip tone="info">{t('acad.asg.awaiting')}</Chip>
                  : a.mine ? <Chip tone="primary">{t('status.SUBMITTED')}</Chip>
                  : a.dueAt < now && !a.allowLate ? <Chip tone="danger">{t('acad.asg.overdue')}</Chip>
                  : <Chip tone="warning">{t('acad.asg.notSubmitted')}</Chip>;
                return (
                  <li key={a.id} className="flex flex-wrap items-center gap-3 py-3 border-b border-border last:border-0">
                    <div className="flex-1 min-w-40">
                      <A href={`${base}/assignments/${a.id}`} className="block font-semibold hover:text-primary-600">{a.title}</A>
                      <span className="text-caption text-muted inline-flex items-center gap-1"><Clock className="size-3.5" />{when(a.dueAt)} · <bdi dir="ltr">{a.group.code}</bdi></span>
                    </div>
                    {state}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title={t('acad.student.exams')} sub={String(exams.length)} />
          {exams.length === 0 ? <EmptyState title={t('acad.exam.empty')} /> : (
            <ul className="flex flex-col">
              {exams.map((e) => {
                const open = e.examAttempts.find((x) => x.status === 'IN_PROGRESS');
                const isOpen = e.opensAt <= now && now <= e.closesAt;
                return (
                  <li key={e.id} className="flex flex-wrap items-center gap-3 py-3 border-b border-border last:border-0">
                    <div className="flex-1 min-w-40">
                      <b className="block font-semibold">{e.title}</b>
                      <span className="text-caption text-muted">{when(e.opensAt)} → {when(e.closesAt)} · {t('acad.exam.minutes', { n: e.durationMinutes })} · {t('acad.exam.attemptsUsed', { used: e.attemptsUsed, total: e.attempts })}</span>
                    </div>
                    {e.approvedPercent != null ? <Chip tone="success"><span className="num">{Math.round(e.approvedPercent)}%</span></Chip>
                      : open ? <StartExamButton examId={e.id} base={base} label={t('acad.exam.continue')} />
                      : isOpen && e.attemptsUsed < e.attempts ? <StartExamButton examId={e.id} base={base} label={t('acad.exam.start')} />
                      : e.attemptsUsed > 0 ? <Chip tone="info">{t('acad.asg.awaiting')}</Chip>
                      : <Chip tone="gray">{now < e.opensAt ? t('acad.exam.notOpen') : t('acad.exam.closed')}</Chip>}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

export async function StudentAssignmentPage({ ctx, locale, base, id }: { ctx: UserCtx; locale: string; base: string; id: string }) {
  const t = await getTranslations();
  const a = await ctx.db.assignment.findFirst({ where: { AND: [scopeWhere(ctx.user, 'assessments', 'assignment'), { id }] }, include: { group: { select: { code: true } }, submissions: { where: { studentId: ctx.user.studentId ?? '__none__' } } } });
  if (!a) notFound();
  const mine = a.submissions[0];
  const approved = await ctx.db.gradeEntry.findFirst({ where: { AND: [scopeWhere(ctx.user, 'grades', 'gradeEntry'), { sourceId: a.id }] } });
  const when = whenFmt(locale, await tzOf(ctx));
  const canSubmit = !mine?.gradedAt && (a.allowLate || a.dueAt > new Date());
  return (
    <>
      <PageHeader title={a.title} description={`${a.group.code} · ${t('acad.asg.due')}: ${when(a.dueAt)}`} actions={<A className="text-primary-600 font-medium" href={`${base}/assignments`}>{t('common.backToList')}</A>} />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.2fr_1fr]">
        <Card>
          <CardHeader title={t('acad.asg.instructions')} />
          <p className="whitespace-pre-wrap">{a.instructions}</p>
          <p className="text-caption text-muted mt-3">{t('acad.asg.maxScore')}: <span className="num">{a.maxScore}</span>{a.allowLate ? ` · ${t('acad.asg.latePenalty')}: ${a.latePenaltyPercent}` : ''}</p>
        </Card>
        <Card>
          <CardHeader title={t('acad.asg.yourWork')} action={mine ? <StatusChip status="SUBMITTED" label={t('acad.asg.submittedAt', { date: when(mine.submittedAt) })} /> : null} />
          {approved ? (
            <div className="flex flex-col gap-1 mb-3">
              <span className="text-caption text-muted">{t('acad.asg.yourGrade')}</span>
              <b className="text-h2 num">{Math.round(approved.scorePercent)}%</b>
              {mine?.feedback ? <p className="text-small">{mine.feedback}</p> : null}
            </div>
          ) : mine?.gradedAt ? <p className="text-small text-info mb-3">{t('acad.asg.awaiting')}</p> : null}
          {mine?.isLate ? <Chip tone="warning">{t('acad.asg.late')}</Chip> : null}
          {canSubmit ? <StudentSubmitForm assignmentId={a.id} maxMb={mb()} resubmit={Boolean(mine)} /> : !mine ? <p className="text-danger">{t('acad.asg.overdue')}</p> : null}
        </Card>
      </div>
    </>
  );
}

export async function ExamAttemptPage({ ctx, base, attemptId }: { ctx: UserCtx; base: string; attemptId: string }) {
  const t = await getTranslations();
  const a = await getAttempt(ctx, attemptId);
  if (a.status !== 'IN_PROGRESS' || !a.questions.length) {
    return (
      <Card className="flex flex-col items-center text-center gap-3 py-12">
        <h1 className="text-h2 font-semibold">{t('acad.exam.done')}</h1>
        <p className="text-muted max-w-md">{t('acad.exam.doneBody')}</p>
        <A className="text-primary-600 font-medium" href={`${base}/assignments`}>{t('common.backToList')}</A>
      </Card>
    );
  }
  return <ExamPlayer attemptId={a.attemptId} title={a.examTitle} expiresAt={a.expiresAt} questions={a.questions} initial={a.answers as Record<string, string | boolean | string[] | null>} />;
}

export async function StudentGradesPage({ ctx, locale }: { ctx: UserCtx; locale: string }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const books = await myGrades(ctx);
  return (
    <>
      <PageHeader title={t('acad.student.grades')} description={t('acad.student.approvedOnly')} />
      {books.length === 0 ? <Card><EmptyState title={t('acad.student.gradesEmpty')} /></Card> : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {books.map((gb) => {
            const row = gb.rows[0];
            return (
              <Card key={gb.group.id}>
                <CardHeader title={<bdi dir="ltr">{gb.group.code}</bdi>} action={row?.total.total != null ? <b className="text-h2 num">{row.total.total}%</b> : null} />
                <ul className="flex flex-col">
                  {gb.scheme.map((c) => (
                    <li key={c.key} className="flex justify-between py-2 border-b border-border last:border-0">
                      <span>{ar ? c.nameAr : c.nameEn} <span className="text-caption text-muted num">{t('acad.weightPct', { w: c.weight })}</span></span>
                      <span className="num font-medium">{row?.total.components[c.key] != null ? `${Math.round(row.total.components[c.key]!)}%` : <span className="text-subtle">{t('acad.student.pending')}</span>}</span>
                    </li>
                  ))}
                </ul>
                {gb.items.filter((it) => row?.cells[`${it.sourceType}:${it.sourceId}`]).length ? (
                  <ul className="mt-3 text-small">
                    {gb.items.filter((it) => row?.cells[`${it.sourceType}:${it.sourceId}`]).map((it) => (
                      <li key={it.sourceId} className="flex justify-between py-1 text-muted"><span>{it.sourceType === 'FINAL_PROJECT' ? t('acad.gb.finalProject') : it.title}</span><span className="num">{row!.cells[`${it.sourceType}:${it.sourceId}`].score}%</span></li>
                    ))}
                  </ul>
                ) : null}
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}

export async function StudentFinalProjectPage({ ctx, locale }: { ctx: UserCtx; locale: string }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const list = await myFinalProjects(ctx);
  const when = whenFmt(locale, await tzOf(ctx));
  return (
    <>
      <PageHeader title={t('acad.fp.title')} />
      {list.length === 0 ? <Card><EmptyState title={t('acad.fp.none')} /></Card> : list.map((p) => {
        const st = p.submission?.status;
        const canSubmit = !st || st === 'SUBMITTED' || st === 'RETURNED';
        return (
          <div key={p.groupId} className="grid grid-cols-1 gap-4 xl:grid-cols-[1.2fr_1fr] mb-4">
            <Card>
              <CardHeader title={<span className="inline-flex items-center gap-2"><Flag className="size-5 text-primary-600" />{ar ? p.brief.titleAr : p.brief.titleEn}</span>} sub={p.groupCode} />
              <p className="whitespace-pre-wrap mb-3">{p.brief.description}</p>
              {p.deadline ? <p className="text-small mb-3">{t('acad.fp.deadline')}: <b>{when(p.deadline)}</b></p> : null}
              <h3 className="font-semibold mb-2">{t('acad.fp.rubric')}</h3>
              <table className="w-full text-small">
                <thead><tr className="text-muted border-b border-border"><th className="text-start font-medium py-1.5">{t('acad.fp.criterion')}</th><th className="text-start font-medium py-1.5">{t('acad.fp.max')}</th><th className="text-start font-medium py-1.5">{t('acad.fp.weight')}</th></tr></thead>
                <tbody>{p.brief.rubric.criteria.map((c) => <tr key={c.id} className="border-b border-border last:border-0"><td className="py-1.5">{ar ? c.nameAr : c.nameEn}</td><td className="py-1.5 num">{c.maxScore}</td><td className="py-1.5 num">{c.weight}%</td></tr>)}</tbody>
              </table>
            </Card>
            <Card>
              <CardHeader title={t('acad.asg.yourWork')} action={st ? <StatusChip status={st} label={t(`status.${st}`)} /> : null} />
              {p.result ? (
                <div className="flex flex-col gap-1 mb-3">
                  <span className="text-caption text-muted">{t('acad.fp.result')}</span>
                  <b className="text-h2 num">{p.result.totalPercent}%</b>
                  <Chip tone={p.result.passed ? 'success' : 'danger'}>{p.result.passed ? t('acad.fp.passed') : t('acad.fp.failed')}</Chip>
                  {p.result.comments ? <p className="text-small mt-1">{p.result.comments}</p> : null}
                </div>
              ) : st === 'EVALUATED' ? <p className="text-small text-info mb-3">{t('acad.fp.awaiting')}</p> : null}
              {p.returnedComment ? <p className="text-small text-danger mb-3">{t('acad.fp.returned')}: {p.returnedComment}</p> : null}
              {p.submission ? <p className="text-caption text-muted mb-3">{t('acad.fp.version', { n: p.submission.version })}{p.submission.link ? ' · ' : ''}{p.submission.link ? <a href={p.submission.link} target="_blank" rel="noopener noreferrer" className="text-primary-600 break-all" dir="ltr">{p.submission.link}</a> : null}</p> : null}
              {canSubmit && !p.result ? <FinalProjectForm groupId={p.groupId} maxMb={mb()} resubmit={Boolean(st)} /> : st === 'EVALUATED' ? <p className="text-caption text-muted">{t('acad.fp.locked')}</p> : null}
            </Card>
          </div>
        );
      })}
    </>
  );
}

/* ───────────── Messages (all roles with communication.message) ───────────── */

export async function MessagesPage({ ctx, locale, base }: { ctx: UserCtx; locale: string; base: string }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const [threads, instructors] = await Promise.all([myThreads(ctx), ctx.user.role === 'STUDENT' ? messageableInstructors(ctx) : Promise.resolve([])]);
  const groups = ctx.user.role === 'INSTRUCTOR' ? await ctx.db.group.findMany({ where: { instructorId: ctx.user.id, status: { in: ['OPEN', 'RUNNING'] } }, select: { id: true, code: true }, take: 50 }) : [];
  const when = whenFmt(locale, await tzOf(ctx));
  const seen = new Set<string>();
  return (
    <>
      <PageHeader title={t('acad.msg.title')} />
      {instructors.length || groups.length ? (
        <Card className="mb-4">
          <CardHeader title={ctx.user.role === 'STUDENT' ? t('acad.msg.newTo') : t('acad.msg.groupThread')} />
          <div className="flex flex-wrap gap-2">
            {instructors.filter((i) => (seen.has(i.userId) ? false : (seen.add(i.userId), true))).map((i) => <OpenThreadButton key={i.userId} kind="direct" targetId={i.userId} base={`${base}/messages`} label={`${ar ? i.nameAr : i.nameEn} · ${i.groupCode}`} />)}
            {groups.map((g) => <OpenThreadButton key={g.id} kind="group" targetId={g.id} base={`${base}/messages`} label={g.code} />)}
          </div>
        </Card>
      ) : null}
      <Card>
        {threads.length === 0 ? <EmptyState title={t('acad.msg.empty')} /> : (
          <ul className="flex flex-col">
            {threads.map((th) => (
              <li key={th.id} className="border-b border-border last:border-0">
                <A href={`${base}/messages/${th.id}`} className="flex items-center gap-3 py-3 hover:bg-surface-2 -mx-2 px-2 rounded-md">
                  <div className="flex-1 min-w-0">
                    <b className="block font-semibold truncate">{th.type === 'GROUP' ? <bdi dir="ltr">{th.title.en}</bdi> : ar ? th.title.ar : th.title.en}</b>
                    <span className="block text-caption text-muted truncate">{th.last?.body ?? ''}</span>
                  </div>
                  {th.last ? <span className="text-caption text-muted shrink-0">{when(th.last.sentAt)}</span> : null}
                  {th.unread ? <Chip tone="primary">{t('acad.msg.unread')}</Chip> : null}
                </A>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

export async function ThreadPage({ ctx, locale, base, id }: { ctx: UserCtx; locale: string; base: string; id: string }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const th = await threadMessages(ctx, id);
  const senders = [...new Set(th.messages.map((m) => m.senderId))];
  const users = await ctx.db.user.findMany({ where: { id: { in: senders } }, include: { instructorProfile: true, studentProfile: true, staffProfile: true }, take: 500 });
  const nameOf = (uid: string) => {
    const u = users.find((x) => x.id === uid);
    const p = u?.instructorProfile ?? u?.studentProfile ?? u?.staffProfile;
    return (ar ? p?.nameAr : p?.nameEn) ?? '';
  };
  const when = whenFmt(locale, await tzOf(ctx));
  const group = th.groupId ? await ctx.db.group.findFirst({ where: { id: th.groupId }, select: { code: true } }) : null;
  const title = th.type === 'GROUP' ? (group?.code ?? '') : nameOf(senders.find((s) => s !== ctx.user.id) ?? '') || t('acad.msg.title');
  return (
    <>
      <PageHeader title={<bdi>{title}</bdi>} actions={<A className="text-primary-600 font-medium" href={`${base}/messages`}>{t('acad.msg.back')}</A>} />
      <Card className="flex flex-col gap-3">
        <ol className="flex flex-col gap-2.5">
          {th.messages.map((m) => {
            const mine = m.senderId === ctx.user.id;
            return (
              <li key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] rounded-lg px-3 py-2 ${mine ? 'bg-primary-600 text-white' : 'bg-surface-2'}`}>
                  <span className={`block text-caption ${mine ? 'text-white/80' : 'text-muted'}`}>{mine ? t('acad.msg.you') : nameOf(m.senderId)} · {when(m.sentAt)}</span>
                  <p className="whitespace-pre-wrap break-words">{m.body}</p>
                </div>
              </li>
            );
          })}
        </ol>
        {th.messages.length === 0 ? <EmptyState title={t('acad.msg.empty')} /> : null}
        <MessageComposer threadId={th.id} disabled={th.type === 'GROUP' && ctx.user.role === 'STUDENT' && !th.studentsCanReply} />
      </Card>
    </>
  );
}
