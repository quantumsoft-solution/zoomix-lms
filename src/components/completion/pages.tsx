import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import QRCode from 'qrcode';
import { Award, CheckCircle2, Pin, XCircle } from 'lucide-react';
import type { UserCtx } from '@/server/ctx';
import { can } from '@/server/auth/permissions';
import { scopeWhere } from '@/server/auth/scope';
import { getCertificate, listCertificates, verifyCertificate } from '@/server/services/certificates';
import { currentDefinition, cycleResults, listCycles, myKpis } from '@/server/services/kpis';
import { band, DEFAULT_WEIGHTS, INDICATORS, type IndicatorKey } from '@/server/services/kpi-calc';
import { listRounds, listTemplates, myOpenSurveys, roundResults, type SurveyQuestion } from '@/server/services/surveys';
import { listAuthored, myAnnouncements } from '@/server/services/announcements';
import { REPORTS, reportsFor, runReport, type ReportFilters, type ReportKey } from '@/server/services/reports';
import { getSettings } from '@/server/settings';
import { env } from '@/server/env';
import { Card, CardHeader, PageHeader } from '@/components/ui/card';
import { Chip, StatusChip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { LinkTabs } from '@/components/ui/tabs';
import { Progress } from '@/components/ui/progress';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/input';
import { A } from '@/components/ui/a';
import { formatDate, formatMoney } from '@/lib/format';
import { ChartCard, Gauge } from './charts';
import {
  AnnouncementForm, CreateCycleForm, CreateRoundForm, CycleActions, DecideCertificate, HandOverForm, HeadReviewForm, KpiDefinitionForm, NominateSubmit, PrintButton, RefreshEligibilityButton, ReportExportButton, RevokeCertificate, SurveyFill, SurveyTemplateForm,
} from './forms';

const BAND_TONE = { excellent: 'success', good: 'primary', improve: 'warning', risk: 'danger' } as const;

/* ───────────── certificates ───────────── */

const CERT_TABS = ['ELIGIBLE', 'NOMINATED', 'ISSUED', 'HANDED_OVER', 'REJECTED', 'REVOKED'] as const;

export async function CertificatesPage({ ctx, locale, base, sp }: { ctx: UserCtx; locale: string; base: string; sp: Record<string, string | undefined> }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const role = ctx.user.role;
  const def = role === 'HEAD_INSTRUCTOR' ? 'ELIGIBLE' : role === 'MANAGER' ? 'NOMINATED' : 'ISSUED';
  const tab = (CERT_TABS as readonly string[]).includes(sp.s ?? '') ? sp.s! : def;
  const rows = await listCertificates(ctx, { status: [tab], q: sp.q });
  const canNominate = can(ctx.user, 'certificates', 'nominate');
  const canDecide = can(ctx.user, 'certificates', 'approve');
  const canHandOver = role === 'RECEPTIONIST' || role === 'ADMIN';
  const canRevoke = role === 'ADMIN';
  const formId = 'nominate-form';
  return (
    <>
      <PageHeader title={t('comp.cert.title')} description={t('comp.cert.sub')} actions={canNominate ? <RefreshEligibilityButton /> : null} />
      <LinkTabs active={tab} items={CERT_TABS.map((s) => ({ key: s, href: `${base}?s=${s}`, label: t(`comp.cert.tabs.${s}`) }))} />
      <Card>
        {rows.length === 0 ? <EmptyState title={t('comp.cert.empty')} /> : (
          <form id={formId} onSubmit={undefined}>
            <div className="overflow-x-auto -mx-5 px-5">
              <table className="w-full text-small min-w-[640px]">
                <thead><tr className="text-muted border-b border-border">
                  {tab === 'ELIGIBLE' && canNominate ? <th className="w-8" /> : null}
                  <th className="text-start font-medium py-2 pe-3">{t('comp.cert.student')}</th>
                  <th className="text-start font-medium py-2 pe-3">{t('comp.cert.group')}</th>
                  <th className="text-start font-medium py-2 pe-3">{t('comp.cert.attendance')}</th>
                  <th className="text-start font-medium py-2 pe-3">{t('comp.cert.grade')}</th>
                  {['ISSUED', 'HANDED_OVER', 'REVOKED'].includes(tab) ? <th className="text-start font-medium py-2 pe-3">{t('comp.cert.number')}</th> : null}
                  <th className="text-start font-medium py-2" />
                </tr></thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.id} className="border-b border-border last:border-0 align-middle">
                      {tab === 'ELIGIBLE' && canNominate ? <td className="py-2"><input type="checkbox" name="nominate" value={c.id} defaultChecked aria-label={c.enrollment.student.nameAr} className="size-4" /></td> : null}
                      <td className="py-2 pe-3"><b className="font-semibold">{ar ? c.enrollment.student.nameAr : c.enrollment.student.nameEn}</b><span className="block text-caption text-muted num">{c.enrollment.student.studentCode}</span></td>
                      <td className="py-2 pe-3"><bdi dir="ltr">{c.enrollment.group.code}</bdi></td>
                      <td className="py-2 pe-3 num">{c.attendancePercent != null ? `${Math.round(c.attendancePercent)}%` : '—'}</td>
                      <td className="py-2 pe-3 num">{c.finalGradePercent != null ? `${Math.round(c.finalGradePercent)}%` : '—'}</td>
                      {['ISSUED', 'HANDED_OVER', 'REVOKED'].includes(tab) ? <td className="py-2 pe-3 num"><bdi dir="ltr">{c.number}</bdi>{c.issuedAt ? <span className="block text-caption text-muted">{formatDate(c.issuedAt, locale)}</span> : null}</td> : null}
                      <td className="py-2">
                        <div className="flex flex-wrap justify-end gap-2">
                          {tab === 'NOMINATED' && canDecide ? <DecideCertificate id={c.id} /> : null}
                          {tab === 'REJECTED' && c.rejectReason ? <span className="text-caption text-danger">{c.rejectReason}</span> : null}
                          {(tab === 'ISSUED' || tab === 'HANDED_OVER') ? <Button asChild size="sm" variant="secondary"><A href={`${base}/${c.id}`}>{t('comp.cert.print')}</A></Button> : null}
                          {tab === 'ISSUED' && canHandOver ? <HandOverForm id={c.id} defaultName={ar ? c.enrollment.student.nameAr : c.enrollment.student.nameEn} /> : null}
                          {(tab === 'ISSUED' || tab === 'HANDED_OVER') && canRevoke ? <RevokeCertificate id={c.id} /> : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </form>
        )}
        {tab === 'ELIGIBLE' && canNominate && rows.length ? <div className="flex justify-end mt-3"><NominateSubmit formId={formId} count={rows.length} /></div> : null}
      </Card>
    </>
  );
}

async function verifyBase(locale: string) {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  const proto = h.get('x-forwarded-proto') ?? (process.env.NODE_ENV === 'production' ? 'https' : 'http');
  const origin = process.env.SINGLE_TENANT_SLUG ? env().APP_URL.replace(/\/$/, '') : `${proto}://${host}`;
  return `${origin}/${locale}/verify`;
}

/** A4 landscape print layout with QR to /verify/{code} (D52). */
export async function CertificatePrintPage({ ctx, locale, id }: { ctx: UserCtx; locale: string; id: string }) {
  const t = await getTranslations('comp.cert');
  const c = await getCertificate(ctx, id);
  if (!c.verificationCode || !['ISSUED', 'HANDED_OVER'].includes(c.status)) notFound();
  const s = await getSettings(ctx.db, ctx.academyId);
  const url = `${await verifyBase(locale)}/${c.verificationCode}`;
  const qr = await QRCode.toString(url, { type: 'svg', margin: 0, width: 120 });
  const ar = locale === 'ar';
  const lv = c.enrollment.group.level;
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="no-print"><PrintButton label={t('print')} /></div>
      <div className="certificate-sheet bg-white text-ink-900 w-full max-w-[1000px] aspect-[297/210] rounded-lg shadow-lg border-[10px] border-double border-primary-600 p-[5%] flex flex-col items-center justify-between text-center">
        <div className="flex flex-col items-center gap-1">
          <Award className="size-12 text-accent-500" />
          <span className="font-bold text-lg">{ar ? s['academy.nameAr'] : s['academy.nameEn']}</span>
        </div>
        <div className="flex flex-col items-center gap-2">
          <h1 className="text-[34px] font-bold text-primary-600 leading-tight">{t('doc.title')}</h1>
          <span className="text-small text-muted">{t('doc.titleAr')}</span>
          <p className="mt-3">{t('doc.body')}</p>
          <p className="text-[30px] font-bold">{ar ? c.enrollment.student.nameAr : c.enrollment.student.nameEn}</p>
          <p className="text-muted">{ar ? c.enrollment.student.nameEn : c.enrollment.student.nameAr}</p>
          <p className="mt-2">{t('doc.completed')}</p>
          <p className="text-xl font-semibold">{ar ? lv.program.nameAr : lv.program.nameEn} — {ar ? lv.nameAr : lv.nameEn}</p>
          {s['certificate.showGrade'] && c.finalGradePercent != null ? <p className="text-small">{t('doc.grade')}: <b className="num">{Math.round(c.finalGradePercent)}%</b></p> : null}
        </div>
        <div className="w-full flex items-end justify-between gap-6 text-start">
          <div className="text-small leading-6">
            <div>{t('doc.number')}: <b className="num"><bdi dir="ltr">{c.number}</bdi></b></div>
            <div>{t('doc.date')}: <b>{c.issuedAt ? formatDate(c.issuedAt, locale) : ''}</b></div>
            <div className="text-caption text-muted">{t('doc.verify')}: <bdi dir="ltr">{url}</bdi></div>
          </div>
          <div className="size-[120px] shrink-0" aria-label={t('verifyLink')} dangerouslySetInnerHTML={{ __html: qr }} />
        </div>
      </div>
    </div>
  );
}

export async function StudentCertificatePage({ ctx, locale, base }: { ctx: UserCtx; locale: string; base: string }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const rows = await listCertificates(ctx);
  return (
    <>
      <PageHeader title={t('nav.certificate')} />
      {rows.length === 0 ? <Card><EmptyState title={t('comp.cert.mineEmpty')} /></Card> : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {rows.map((c) => (
            <Card key={c.id} className="flex flex-col gap-2">
              <div className="flex items-center gap-3">
                <span className="size-10 rounded-md bg-accent-500/20 text-accent-500 grid place-items-center"><Award className="size-5" /></span>
                <div className="flex-1 min-w-0">
                  <b className="block font-semibold">{ar ? c.enrollment.group.level.program.nameAr : c.enrollment.group.level.program.nameEn}</b>
                  <span className="text-caption text-muted">{ar ? c.enrollment.group.level.nameAr : c.enrollment.group.level.nameEn} · <bdi dir="ltr">{c.number}</bdi></span>
                </div>
                <StatusChip status={c.status} label={t(`status.${c.status}`)} />
              </div>
              {c.status !== 'REVOKED' ? <A href={`${base}/certificate/${c.id}`} className="text-primary-600 font-medium">{t('comp.cert.download')}</A> : null}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

/** Public verification result (tenant-resolved, rate-limited by the caller). */
export async function VerifyResult({ db, code, locale }: { db: UserCtx['db']; code: string; locale: string }) {
  const t = await getTranslations('comp.verify');
  const v = await verifyCertificate(db, code.trim().toUpperCase());
  const ar = locale === 'ar';
  if (!v) return <Card className="flex items-center gap-3 border-danger/40"><XCircle className="size-6 text-danger" /><b>{t('notFound')}</b></Card>;
  return (
    <Card className={`flex flex-col gap-3 ${v.valid ? 'border-success/40' : 'border-danger/40'}`}>
      <div className="flex items-center gap-2">{v.valid ? <CheckCircle2 className="size-6 text-success" /> : <XCircle className="size-6 text-danger" />}<b className={v.valid ? 'text-success' : 'text-danger'}>{v.valid ? t('valid') : t('revoked')}</b></div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-small">
        <dt className="text-muted">{t('name')}</dt><dd className="font-semibold">{ar ? v.name.ar : v.name.en}</dd>
        <dt className="text-muted">{t('program')}</dt><dd>{ar ? v.program.ar : v.program.en}</dd>
        <dt className="text-muted">{t('level')}</dt><dd>{ar ? v.level.ar : v.level.en}</dd>
        <dt className="text-muted">{t('issued')}</dt><dd>{v.issuedAt ? formatDate(v.issuedAt, locale) : '—'}</dd>
        <dt className="text-muted">{t('number')}</dt><dd className="num"><bdi dir="ltr">{v.number}</bdi></dd>
      </dl>
    </Card>
  );
}

/* ───────────── KPIs ───────────── */

export async function KpiHome({ ctx, locale, base }: { ctx: UserCtx; locale: string; base: string }) {
  const t = await getTranslations();
  const isHead = ctx.user.role === 'HEAD_INSTRUCTOR';
  const [def, cycles] = await Promise.all([currentDefinition(ctx.db), listCycles(ctx)]);
  const weights = def ? Object.fromEntries((def.indicators as { key: string; weight: number }[]).map((i) => [i.key, i.weight])) : DEFAULT_WEIGHTS;
  return (
    <>
      <PageHeader title={t('comp.kpi.title')} description={t('comp.kpi.sub')} actions={isHead && def ? <CreateCycleForm /> : null} />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_1.4fr]">
        <Card>
          <CardHeader title={t('comp.kpi.definition')} sub={def ? t('comp.kpi.version', { n: def.version }) : undefined} />
          {isHead ? (
            <KpiDefinitionForm indicators={INDICATORS.map((k) => ({ key: k, label: t(`comp.kpi.ind.${k}`) }))} initial={weights as Record<string, number>} cycleType={def?.cycleType ?? 'QUARTERLY'} />
          ) : (
            <ul className="flex flex-col gap-2">{INDICATORS.filter((k) => (weights as Record<string, number>)[k]).map((k) => <li key={k} className="flex justify-between text-small"><span>{t(`comp.kpi.ind.${k}`)}</span><span className="num font-semibold">{(weights as Record<string, number>)[k]}%</span></li>)}</ul>
          )}
        </Card>
        <Card>
          <CardHeader title={t('comp.kpi.cycles')} sub={String(cycles.length)} />
          {cycles.length === 0 ? <EmptyState title={t('comp.kpi.noCycles')} /> : (
            <ul className="flex flex-col">
              {cycles.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 py-3 border-b border-border last:border-0">
                  <div className="flex-1 min-w-40">
                    <A href={`${base}/${c.id}`} className="block font-semibold hover:text-primary-600">{c.name}</A>
                    <span className="text-caption text-muted">{formatDate(c.startDate, locale)} → {formatDate(c.endDate, locale)} · {t('comp.kpi.version', { n: c.definition.version })} · {c._count.results}</span>
                  </div>
                  <Chip tone={c.status === 'PUBLISHED' ? 'success' : c.status === 'CALCULATED' ? 'info' : 'gray'}>{t(`comp.kpi.status.${c.status}`)}</Chip>
                  {isHead ? <CycleActions cycleId={c.id} status={c.status} /> : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

type Score = { raw: number; normalized: number; weight: number; sources: string[]; parts?: Record<string, number> } | null;

export async function KpiCyclePage({ ctx, locale, base, id }: { ctx: UserCtx; locale: string; base: string; id: string }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const { cycle, results, levels } = await cycleResults(ctx, id);
  const isHead = ctx.user.role === 'HEAD_INSTRUCTOR' && cycle.status !== 'PUBLISHED';
  const defs = (cycle.definition.indicators as { key: IndicatorKey; weight: number }[]);
  const peers = [...new Set(results.map((r) => r.levelId))];
  return (
    <>
      <PageHeader title={cycle.name} description={`${formatDate(cycle.startDate, locale)} → ${formatDate(cycle.endDate, locale)} · ${t(`comp.kpi.status.${cycle.status}`)}`} actions={<A className="text-primary-600 font-medium" href={base}>{t('common.backToList')}</A>} />
      {results.length === 0 ? <Card><EmptyState title={t('comp.kpi.noResults')} /></Card> : peers.map((lv) => {
        const level = levels.find((l) => l.id === lv);
        const rows = results.filter((r) => r.levelId === lv);
        return (
          <Card key={lv ?? 'none'} className="mb-4">
            <CardHeader title={level ? `${level.program.code} · ${ar ? level.nameAr : level.nameEn}` : '—'} sub={t('comp.kpi.peer')} />
            <div className="overflow-x-auto -mx-5 px-5">
              <table className="w-full text-small min-w-[760px]">
                <thead><tr className="text-muted border-b border-border">
                  <th className="text-start font-medium py-2 pe-3">{t('comp.kpi.rank')}</th>
                  <th className="text-start font-medium py-2 pe-3">{t('comp.kpi.instructor')}</th>
                  {defs.map((d) => <th key={d.key} className="text-start font-medium py-2 pe-2" title={t(`comp.kpi.ind.${d.key}`)}>{t(`comp.kpi.ind.${d.key}`).split(' ')[0]} <span className="num">{d.weight}%</span></th>)}
                  <th className="text-start font-medium py-2">{t('comp.kpi.total')}</th>
                </tr></thead>
                <tbody>
                  {rows.map((r) => {
                    const s = r.indicatorScores as Record<string, Score>;
                    const b = band(r.totalScore);
                    return (
                      <tr key={r.id} className="border-b border-border last:border-0 align-top">
                        <td className="py-2 pe-3 num font-bold">{r.rankInPeer ?? '—'}</td>
                        <td className="py-2 pe-3">
                          <b className="font-semibold">{ar ? r.instructor.instructorProfile?.nameAr : r.instructor.instructorProfile?.nameEn}</b>
                          {isHead ? <details className="mt-1"><summary className="text-caption text-primary-600 cursor-pointer">{t('comp.kpi.review')}</summary><div className="pt-2"><HeadReviewForm resultId={r.id} initial={(s.headReview?.parts as never) ?? null} /></div></details> : null}
                        </td>
                        {defs.map((d) => <td key={d.key} className="py-2 pe-2 num" title={s[d.key] ? `raw ${s[d.key]!.raw} · ${s[d.key]!.sources.length}` : t('comp.kpi.naHint')}>{s[d.key] ? Math.round(s[d.key]!.normalized) : <span className="text-subtle">{t('comp.kpi.na')}</span>}</td>)}
                        <td className="py-2"><span className="num font-bold me-2">{Math.round(r.totalScore)}</span>{b ? <Chip tone={BAND_TONE[b]}>{t(`comp.kpi.bands.${b}`)}</Chip> : null}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        );
      })}
    </>
  );
}

export async function MyKpisPage({ ctx, locale }: { ctx: UserCtx; locale: string }) {
  const t = await getTranslations();
  const { rows, levels } = await myKpis(ctx);
  const rounds = (await listRounds(ctx)).filter((r) => r._count.responses >= 3).slice(0, 6);
  const agg = await Promise.all(rounds.map((r) => roundResults(ctx, r.id)));
  if (!rows.length) return (<><PageHeader title={t('comp.kpi.mine')} /><Card><EmptyState title={t('comp.kpi.mineEmpty')} /></Card></>);
  const latestCycle = rows[rows.length - 1].cycleId;
  const latest = rows.filter((r) => r.cycleId === latestCycle);
  const byCycle = [...new Map(rows.map((r) => [r.cycleId, r])).values()].map((r) => ({ cycle: r.cycle.name, total: Math.round(rows.filter((x) => x.cycleId === r.cycleId).reduce((s, x) => s + x.totalScore, 0) / rows.filter((x) => x.cycleId === r.cycleId).length) }));
  return (
    <>
      <PageHeader title={t('comp.kpi.mine')} description={latest[0].cycle.name} />
      {latest.map((r) => {
        const s = r.indicatorScores as Record<string, Score>;
        const b = band(r.totalScore);
        const lv = levels.find((l) => l.id === r.levelId);
        return (
          <div key={r.id} className="grid grid-cols-1 gap-4 xl:grid-cols-[320px_1fr] mb-4">
            <Card className="flex flex-col items-center justify-center gap-2">
              <Gauge value={r.totalScore} label={b ? t(`comp.kpi.bands.${b}`) : ''} tone={b ? BAND_TONE[b] : 'primary'} />
              <span className="text-caption text-muted">{lv ? `${lv.program.code} · ${locale === 'ar' ? lv.nameAr : lv.nameEn}` : ''}{r.rankInPeer ? ` · ${t('comp.kpi.rank')} ${r.rankInPeer}` : ''}</span>
            </Card>
            <Card>
              <CardHeader title={t('comp.kpi.breakdown')} />
              <ul className="flex flex-col gap-3">
                {INDICATORS.filter((k) => k in s).map((k) => (
                  <li key={k}>
                    <div className="flex justify-between text-small mb-1"><span>{t(`comp.kpi.ind.${k}`)} <span className="text-caption text-muted num">{s[k]?.weight ?? ''}%</span></span><span className="num font-semibold">{s[k] ? Math.round(s[k]!.normalized) : t('comp.kpi.na')}</span></div>
                    <Progress value={s[k]?.normalized ?? 0} />
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        );
      })}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {byCycle.length > 1 ? <Card><CardHeader title={t('comp.kpi.trend')} /><ChartCard type="line" data={byCycle} x="cycle" series={['total']} labels={{ total: t('comp.kpi.total') }} rtl={locale === 'ar'} /></Card> : null}
        {agg.length ? (
          <Card>
            <CardHeader title={t('nav.surveys')} />
            <ul className="flex flex-col">{agg.map((a) => <li key={a.round.id} className="flex justify-between py-2 border-b border-border last:border-0 text-small"><span><bdi dir="ltr">{a.round.groupCode}</bdi> · {a.round.title}</span><span className="num font-semibold">{!a.result.hidden ? `${a.result.overall ?? '—'} / 5` : '—'}</span></li>)}</ul>
          </Card>
        ) : null}
      </div>
    </>
  );
}

/* ───────────── surveys ───────────── */

export async function SurveysHome({ ctx, locale, base }: { ctx: UserCtx; locale: string; base: string }) {
  const t = await getTranslations();
  const isHead = ctx.user.role === 'HEAD_INSTRUCTOR';
  const [templates, rounds] = await Promise.all([listTemplates(ctx), listRounds(ctx)]);
  const groups = isHead ? await ctx.db.group.findMany({ where: { AND: [scopeWhere(ctx.user, 'surveys', 'group'), { status: { in: ['RUNNING', 'COMPLETED'] } }] }, select: { id: true, code: true }, orderBy: { code: 'asc' }, take: 300 }) : [];
  const ar = locale === 'ar';
  return (
    <>
      <PageHeader title={t('comp.survey.title')} actions={isHead ? <div className="flex gap-2"><SurveyTemplateForm /><CreateRoundForm templates={templates.filter((x) => x.isActive).map((x) => ({ id: x.id, label: x.title }))} groups={groups.map((g) => ({ id: g.id, label: g.code }))} /></div> : null} />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_2fr]">
        <Card>
          <CardHeader title={t('comp.survey.templates')} sub={String(templates.length)} />
          <ul className="flex flex-col">{templates.map((x) => <li key={x.id} className="flex justify-between py-2 border-b border-border last:border-0"><span className="font-medium">{x.title}</span><span className="text-caption text-muted">{(x.questions as unknown[]).length} · {x._count.rounds}</span></li>)}</ul>
        </Card>
        <Card>
          <CardHeader title={t('comp.survey.rounds')} sub={String(rounds.length)} />
          {rounds.length === 0 ? <EmptyState title={t('comp.survey.empty')} /> : (
            <ul className="flex flex-col">
              {rounds.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-3 py-3 border-b border-border last:border-0">
                  <div className="flex-1 min-w-40">
                    <A href={`${base}/${r.id}`} className="block font-semibold hover:text-primary-600"><bdi dir="ltr">{r.group.code}</bdi> · {r.template.title}</A>
                    <span className="text-caption text-muted">{(ar ? r.group.instructor?.instructorProfile?.nameAr : r.group.instructor?.instructorProfile?.nameEn) ?? ''} · {formatDate(r.opensAt, locale)} → {formatDate(r.closesAt, locale)}</span>
                  </div>
                  <Chip tone={r._count.responses >= 3 ? 'success' : 'gray'}>{t('comp.survey.responses', { count: r._count.responses })}</Chip>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

export async function SurveyResultsPage({ ctx, locale, base, id }: { ctx: UserCtx; locale: string; base: string; id: string }) {
  const t = await getTranslations();
  const { round, questions, result } = await roundResults(ctx, id);
  const ar = locale === 'ar';
  return (
    <>
      <PageHeader title={`${round.groupCode} · ${round.title}`} description={`${formatDate(round.opensAt, locale)} → ${formatDate(round.closesAt, locale)}`} actions={<A className="text-primary-600 font-medium" href={base}>{t('common.backToList')}</A>} />
      {result.hidden ? <Card><EmptyState title={t('comp.survey.hidden', { count: result.count })} /></Card> : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Card className="flex flex-col items-center gap-2 justify-center">
            <Gauge value={result.overall != null ? ((result.overall - 1) / 4) * 100 : null} label={`${t('comp.survey.overall')} ${result.overall ?? '—'} / 5`} tone="primary" />
            <span className="text-caption text-muted">{t('comp.survey.responses', { count: result.count })}</span>
          </Card>
          <Card>
            <ul className="flex flex-col gap-4">
              {result.perQuestion.map((p) => {
                const q = questions.find((x) => x.id === p.id) as SurveyQuestion;
                return (
                  <li key={p.id}>
                    <b className="block font-medium mb-1">{ar ? q.textAr : q.textEn}</b>
                    {'avg' in p ? (
                      <div className="flex items-center gap-3"><Progress value={p.avg ? ((p.avg - 1) / 4) * 100 : 0} /><span className="num font-semibold shrink-0">{p.avg ?? '—'}</span></div>
                    ) : (
                      <ul className="flex flex-col gap-1 text-small">{('comments' in p ? p.comments : []).map((c, i) => <li key={i} className="bg-surface-2 rounded-md px-2 py-1">{c}</li>)}</ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      )}
    </>
  );
}

export async function StudentSurveysPage({ ctx, locale }: { ctx: UserCtx; locale: string }) {
  const t = await getTranslations();
  const open = await myOpenSurveys(ctx);
  const ar = locale === 'ar';
  return (
    <>
      <PageHeader title={t('nav.surveys')} description={t('comp.survey.anon')} />
      {open.length === 0 ? <Card><EmptyState title={t('comp.survey.none')} /></Card> : open.map((r) => (
        <Card key={r.id} className="mb-4">
          <CardHeader title={`${t('comp.survey.fill')} · ${(ar ? r.group.instructor?.instructorProfile?.nameAr : r.group.instructor?.instructorProfile?.nameEn) ?? ''}`} sub={r.group.code} />
          <SurveyFill roundId={r.id} questions={r.template.questions as unknown as SurveyQuestion[]} locale={locale} />
        </Card>
      ))}
    </>
  );
}

/* ───────────── announcements ───────────── */

export async function AnnouncementFeed({ ctx, locale, take = 5 }: { ctx: UserCtx; locale: string; take?: number }) {
  const t = await getTranslations('comp.ann');
  const rows = await myAnnouncements(ctx, take);
  if (!rows.length) return null;
  return (
    <Card>
      <CardHeader title={t('feed')} />
      <ul className="flex flex-col">
        {rows.map((a) => (
          <li key={a.id} className="py-2.5 border-b border-border last:border-0">
            <div className="flex items-center gap-2"><b className="font-semibold flex-1">{a.title}</b>{a.pinned ? <Chip tone="warning"><Pin className="size-3.5" aria-label={t('pinned')} /></Chip> : null}<span className="text-caption text-muted">{formatDate(a.publishAt, locale)}</span></div>
            <p className="text-small text-muted whitespace-pre-wrap mt-0.5">{a.body}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export async function AnnouncementsPage({ ctx, locale }: { ctx: UserCtx; locale: string }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const role = ctx.user.role;
  const [rows, branches, groups] = await Promise.all([
    listAuthored(ctx),
    role === 'ADMIN' || role === 'MANAGER' ? ctx.db.branch.findMany({ where: { isActive: true }, take: 50 }) : Promise.resolve([]),
    role === 'INSTRUCTOR' ? ctx.db.group.findMany({ where: { instructorId: ctx.user.id, status: { in: ['OPEN', 'RUNNING'] } }, select: { id: true, code: true }, take: 50 }) : role === 'ADMIN' || role === 'MANAGER' ? ctx.db.group.findMany({ where: { status: { in: ['OPEN', 'RUNNING'] } }, select: { id: true, code: true }, orderBy: { code: 'asc' }, take: 200 }) : Promise.resolve([]),
  ]);
  const roleOpts = role === 'ADMIN' || role === 'MANAGER' ? (['STUDENT', 'INSTRUCTOR', 'RECEPTIONIST', 'HEAD_INSTRUCTOR', 'MANAGER'] as const).map((r) => ({ id: r, label: t(`roles.${r}`) })) : role === 'RECEPTIONIST' ? (['STUDENT', 'INSTRUCTOR'] as const).map((r) => ({ id: r, label: t(`roles.${r}`) })) : [];
  return (
    <>
      <PageHeader title={t('comp.ann.title')} actions={<AnnouncementForm canPin={role === 'ADMIN' || role === 'MANAGER'} roles={roleOpts} branches={branches.map((b) => ({ id: b.id, label: ar ? b.nameAr : b.nameEn }))} groups={groups.map((g) => ({ id: g.id, label: g.code }))} groupRequired={role === 'INSTRUCTOR'} />} />
      <Card>
        {rows.length === 0 ? <EmptyState title={t('comp.ann.empty')} /> : (
          <ul className="flex flex-col">
            {rows.map((a) => (
              <li key={a.id} className="py-3 border-b border-border last:border-0">
                <div className="flex items-center gap-2"><b className="font-semibold flex-1">{a.title}</b>{a.pinned ? <Chip tone="warning"><Pin className="size-3.5" aria-label={t('comp.ann.pinned')} /></Chip> : null}<span className="text-caption text-muted">{formatDate(a.publishAt, locale)}</span></div>
                <p className="text-small text-muted whitespace-pre-wrap mt-0.5">{a.body}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

/* ───────────── reports ───────────── */

const MONEY = new Set(['collected', 'expected', 'remaining', 'revenue', 'CASH', 'BANK_TRANSFER', 'WALLET', 'CARD_POS', 'OTHER', 'dues', 'discounts', 'b0', 'b31', 'b60', 'm_CASH', 'm_BANK_TRANSFER', 'm_WALLET', 'm_CARD_POS', 'm_OTHER']);

export async function ReportsPage({ ctx, locale, base, reportKey, sp }: { ctx: UserCtx; locale: string; base: string; reportKey?: string; sp: Record<string, string | undefined> }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const keys = reportsFor(ctx.user);
  if (!keys.length) notFound();
  const key = (reportKey && keys.includes(reportKey as ReportKey) ? reportKey : keys[0]) as ReportKey;
  if (reportKey && key !== reportKey) notFound();
  const f: ReportFilters = { branchId: sp.branchId || undefined, programId: sp.programId || undefined, groupId: sp.groupId || undefined, from: sp.from ? new Date(sp.from) : undefined, to: sp.to ? new Date(`${sp.to}T23:59:59`) : undefined };
  const settings = await getSettings(ctx.db, ctx.academyId);
  const currency = settings['academy.currency'] ?? 'EGP';
  const [res, branches, groups, programs] = await Promise.all([
    runReport(ctx, key, f),
    can(ctx.user, 'branches', 'view') && ['ADMIN', 'MANAGER'].includes(ctx.user.role) ? ctx.db.branch.findMany({ where: { isActive: true }, take: 50 }) : Promise.resolve([]),
    ctx.user.role !== 'STUDENT' ? ctx.db.group.findMany({ where: { AND: [scopeWhere(ctx.user, REPORTS[key].module === 'branches' ? 'groups' : REPORTS[key].module, 'group'), { deletedAt: null }] }, select: { id: true, code: true }, orderBy: { code: 'asc' }, take: 300 }).catch(() => []) : Promise.resolve([]),
    ['ADMIN', 'MANAGER'].includes(ctx.user.role) ? ctx.db.program.findMany({ where: { isActive: true, deletedAt: null }, take: 50 }) : Promise.resolve([]),
  ]);
  const label = (c: string) => (t.has(`comp.rep.col.${c}`) ? t(`comp.rep.col.${c}` as never) : c.startsWith('c_') ? c.slice(2) : c);
  const cell = (c: string, v: unknown) => {
    if (v == null) return '—';
    if (typeof v === 'number' && MONEY.has(c)) return formatMoney(v, locale, currency);
    if (c === 'band' && typeof v === 'string') return t(`comp.kpi.bands.${v}` as never);
    if (c === 'status' && typeof v === 'string' && t.has(`status.${v}`)) return t(`status.${v}` as never);
    return String(v);
  };
  const rowsView = res.rows.map((r) => (ar ? r : { ...r, student: r.studentEn ?? r.student, instructor: r.instructorEn ?? r.instructor, branch: r.branchEn ?? r.branch }));
  const sp2 = Object.fromEntries(Object.entries(sp).filter(([, v]) => v));
  return (
    <div className="report-print">
      <PageHeader title={t(`comp.rep.names.${key}`)} description={t('comp.rep.sub')} actions={<div className="flex flex-wrap gap-2 no-print">{can(ctx.user, 'reports', 'export') ? <ReportExportButton reportKey={key} filters={{ ...sp2, ...(f.to ? { to: f.to.toISOString() } : {}) }} /> : null}<PrintButton label={t('comp.rep.print')} /></div>} />
      <nav className="flex gap-2 overflow-x-auto mb-4 no-print" aria-label={t('comp.rep.pick')}>
        {keys.map((k) => <A key={k} href={`${base}/${k}`} aria-current={k === key ? 'page' : undefined} className={`shrink-0 h-9 px-3 inline-flex items-center rounded-full border text-small ${k === key ? 'bg-primary-600 text-white border-primary-600' : 'border-border-strong hover:bg-surface-2'}`}>{t(`comp.rep.names.${k}`)}</A>)}
      </nav>
      <Card className="mb-4 no-print">
        <form method="get" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6 items-end">
          <Field label={t('comp.rep.from')} htmlFor="rf-from"><Input id="rf-from" name="from" type="date" defaultValue={sp.from} dir="ltr" /></Field>
          <Field label={t('comp.rep.to')} htmlFor="rf-to"><Input id="rf-to" name="to" type="date" defaultValue={sp.to} dir="ltr" /></Field>
          {branches.length ? <Field label={t('comp.rep.branch')} htmlFor="rf-b"><Select id="rf-b" name="branchId" defaultValue={sp.branchId ?? ''}><option value="">{t('comp.rep.any')}</option>{branches.map((b) => <option key={b.id} value={b.id}>{ar ? b.nameAr : b.nameEn}</option>)}</Select></Field> : null}
          {programs.length ? <Field label={t('comp.rep.program')} htmlFor="rf-p"><Select id="rf-p" name="programId" defaultValue={sp.programId ?? ''}><option value="">{t('comp.rep.any')}</option>{programs.map((p) => <option key={p.id} value={p.id}>{ar ? p.nameAr : p.nameEn}</option>)}</Select></Field> : null}
          {groups.length ? <Field label={t('comp.rep.group')} htmlFor="rf-g"><Select id="rf-g" name="groupId" defaultValue={sp.groupId ?? ''}><option value="">{t('comp.rep.any')}</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.code}</option>)}</Select></Field> : null}
          <Button type="submit">{t('comp.rep.apply')}</Button>
        </form>
      </Card>
      {Object.keys(res.summary).length && !res.summary.needsGroup ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6 mb-4">
          {Object.entries(res.summary).map(([k, v]) => (
            <Card key={k} className="py-3"><span className="block text-caption text-muted">{t.has(`comp.rep.sum.${k}`) ? t(`comp.rep.sum.${k}` as never) : k}</span><b className="num text-lg">{cell(k, v) ?? String(v)}</b></Card>
          ))}
        </div>
      ) : null}
      {res.summary.needsGroup ? <Card><EmptyState title={t('comp.rep.needsGroup')} /></Card> : res.rows.length === 0 ? <Card><EmptyState title={t('comp.rep.empty')} /></Card> : (
        <>
          {res.chart && res.rows.length > 1 ? <Card className="mb-4"><ChartCard type={res.chart.type} data={rowsView as never} x={res.chart.x} series={res.chart.series} labels={Object.fromEntries(res.chart.series.map((s) => [s, label(s)]))} rtl={ar} /></Card> : null}
          <Card>
            <div className="overflow-x-auto -mx-5 px-5">
              <table className="w-full text-small">
                <thead><tr className="text-muted border-b border-border">{res.columns.map((c) => <th key={c} className="text-start font-medium py-2 pe-3 whitespace-nowrap">{label(c)}</th>)}</tr></thead>
                <tbody>{rowsView.slice(0, 500).map((r, i) => <tr key={i} className="border-b border-border last:border-0">{res.columns.map((c) => <td key={c} className="py-2 pe-3 whitespace-nowrap num">{cell(c, r[c]) ?? String(r[c] ?? '—')}</td>)}</tr>)}</tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

/* ───────────── head: instructors ───────────── */

export async function InstructorsPage({ ctx, locale, base }: { ctx: UserCtx; locale: string; base: string }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const rows = await ctx.db.user.findMany({
    where: { AND: [scopeWhere(ctx.user, 'kpis', 'instructor'), { isActive: true, deletedAt: null }] },
    select: { id: true, email: true, instructorProfile: { select: { nameAr: true, nameEn: true } }, instructedGroups: { where: { status: { in: ['OPEN', 'RUNNING'] } }, select: { code: true }, take: 20 } },
    orderBy: { createdAt: 'asc' },
    take: 300,
  });
  const results = await ctx.db.kpiResult.findMany({ where: { instructorId: { in: rows.map((r) => r.id) }, cycle: { status: { in: ['CALCULATED', 'PUBLISHED'] } } }, include: { cycle: { select: { id: true, name: true, endDate: true } } }, orderBy: { cycle: { endDate: 'desc' } }, take: 2000 });
  return (
    <>
      <PageHeader title={t('nav.instructors')} />
      <Card>
        {rows.length === 0 ? <EmptyState title={t('comp.rep.empty')} /> : (
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full text-small min-w-[560px]">
              <thead><tr className="text-muted border-b border-border"><th className="text-start font-medium py-2 pe-3">{t('comp.kpi.instructor')}</th><th className="text-start font-medium py-2 pe-3">{t('nav.groups')}</th><th className="text-start font-medium py-2 pe-3">{t('comp.kpi.total')}</th><th className="text-start font-medium py-2">{t('comp.kpi.trend')}</th></tr></thead>
              <tbody>{rows.map((u) => {
                const mine = results.filter((r) => r.instructorId === u.id);
                const latest = mine[0];
                const b = latest ? band(latest.totalScore) : null;
                return (
                  <tr key={u.id} className="border-b border-border last:border-0 align-top">
                    <td className="py-2 pe-3"><b className="font-semibold">{(ar ? u.instructorProfile?.nameAr : u.instructorProfile?.nameEn) ?? u.email}</b></td>
                    <td className="py-2 pe-3">{u.instructedGroups.map((g) => <bdi key={g.code} dir="ltr" className="inline-block me-2">{g.code}</bdi>)}</td>
                    <td className="py-2 pe-3">{latest ? <A href={`${base.replace(/\/instructors$/, '/kpis')}/${latest.cycle.id}`} className="inline-flex items-center gap-2"><span className="num font-semibold">{Math.round(latest.totalScore)}</span>{b ? <Chip tone={BAND_TONE[b]}>{t(`comp.kpi.bands.${b}`)}</Chip> : null}</A> : '—'}</td>
                    <td className="py-2 num text-muted">{mine.slice(0, 4).reverse().map((r) => Math.round(r.totalScore)).join(' → ') || '—'}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
