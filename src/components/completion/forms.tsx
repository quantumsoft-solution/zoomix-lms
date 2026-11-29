'use client';
import * as React from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Check, Download, FileDown, Plus, RefreshCw, Send, Trash2, Undo2, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { Dialog, DialogTrigger, Modal } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { useAction } from '@/components/forms/use-action';
import { A } from '@/components/ui/a';
import { withBase } from '@/lib/paths';
import {
  calculateKpiCycleAction, createAnnouncementAction, createKpiCycleAction, createSurveyRoundAction, decideCertificateAction, exportAcademyDataAction, exportReportAction, handOverAction, nominateAction,
  publishKpiCycleAction, refreshEligibilityAction, revokeCertificateAction, saveHeadReviewAction, saveKpiDefinitionAction, saveSurveyTemplateAction, submitSurveyAction,
} from '@/app/[locale]/app/completion-actions';

/* ───────────── jobs ───────────── */

function useJob() {
  const [job, setJob] = React.useState<{ id: string; status: string; progress: number } | null>(null);
  React.useEffect(() => {
    if (!job || job.status === 'DONE' || job.status === 'FAILED') return;
    const h = setInterval(async () => {
      const r = await fetch(withBase(`/api/jobs/${job.id}`), { cache: 'no-store' });
      if (r.ok) {
        const j = await r.json();
        setJob({ id: job.id, status: j.status, progress: j.progress });
      }
    }, 1500);
    return () => clearInterval(h);
  }, [job]);
  return [job, setJob] as const;
}

export function ReportExportButton({ reportKey, filters }: { reportKey: string; filters: Record<string, string | undefined> }) {
  const t = useTranslations('comp.rep');
  const { run, pending } = useAction(exportReportAction);
  const [job, setJob] = useJob();
  if (job?.status === 'DONE') return <Button asChild variant="secondary"><A href={`/api/jobs/${job.id}/download`} download><Download />{t('ready')}</A></Button>;
  return (
    <Button variant="secondary" disabled={pending || !!job} onClick={async () => {
      const clean = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
      const r = await run({ key: reportKey as never, filters: clean });
      if (r.ok) setJob({ id: r.data.jobId, status: 'QUEUED', progress: 0 });
    }}>
      <FileDown />{job ? t('exporting', { progress: job.progress }) : t('export')}
    </Button>
  );
}

export function PrintButton({ label }: { label: string }) {
  return <Button variant="secondary" onClick={() => window.print()} className="no-print"><Printer />{label}</Button>;
}

export function AcademyExportButton() {
  const t = useTranslations('comp.data');
  const { run, pending } = useAction(exportAcademyDataAction);
  const [job, setJob] = useJob();
  if (job?.status === 'DONE') return <Button asChild><A href={`/api/jobs/${job.id}/download`} download><Download />{t('ready')}</A></Button>;
  return (
    <Button disabled={pending || !!job} onClick={async () => {
      const r = await run({});
      if (r.ok) setJob({ id: r.data.jobId, status: 'QUEUED', progress: 0 });
    }}>
      <FileDown />{job ? t('running', { progress: job.progress }) : t('start')}
    </Button>
  );
}

/* ───────────── certificates ───────────── */

export function RefreshEligibilityButton({ groupId }: { groupId?: string }) {
  const t = useTranslations('comp.cert');
  const router = useRouter();
  const toast = useToast();
  const { run, pending } = useAction(refreshEligibilityAction);
  return <Button variant="secondary" size="sm" disabled={pending} onClick={async () => {
    const r = await run({ groupId });
    if (r.ok) {
      toast('success', t('refreshed', { created: r.data.created }));
      router.refresh();
    }
  }}><RefreshCw />{t('refresh')}</Button>;
}

/** Simple bulk nominate driven by native checkboxes inside a form. */
export function NominateSubmit({ formId, count }: { formId: string; count: number }) {
  const t = useTranslations('comp.cert');
  const router = useRouter();
  const { run, pending } = useAction(nominateAction, { successMessage: t('nominated') });
  return <Button disabled={pending || !count} onClick={async () => {
    const form = document.getElementById(formId) as HTMLFormElement | null;
    const ids = form ? new FormData(form).getAll('nominate').map(String) : [];
    if (ids.length && (await run({ ids })).ok) router.refresh();
  }}><Send />{t('nominate', { count })}</Button>;
}

export function DecideCertificate({ id }: { id: string }) {
  const t = useTranslations('comp.cert');
  const router = useRouter();
  const toast = useToast();
  const [reason, setReason] = React.useState('');
  const { run, pending } = useAction(decideCertificateAction);
  const go = async (approve: boolean) => {
    const r = await run({ id, approve, reason: reason.trim() || undefined });
    if (r.ok) {
      toast('success', r.data.status === 'ISSUED' ? t('issued', { number: r.data.number ?? '' }) : t('rejected'));
      router.refresh();
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input aria-label={t('reason')} placeholder={t('reason')} value={reason} onChange={(e) => setReason(e.target.value)} className="h-8 w-40" />
      <Button size="sm" variant="secondary" disabled={pending || reason.trim().length < 3} onClick={() => go(false)}><Undo2 />{t('reject')}</Button>
      <Button size="sm" disabled={pending} onClick={() => go(true)}><Check />{t('approve')}</Button>
    </div>
  );
}

export function HandOverForm({ id, defaultName }: { id: string; defaultName: string }) {
  const t = useTranslations('comp.cert');
  const router = useRouter();
  const [name, setName] = React.useState(defaultName);
  const { run, pending } = useAction(handOverAction, { successMessage: t('handedOver') });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input aria-label={t('handedTo')} value={name} onChange={(e) => setName(e.target.value)} className="h-8 w-44" />
      <Button size="sm" disabled={pending || name.trim().length < 2} onClick={async () => (await run({ id, toName: name })).ok && router.refresh()}>{t('handOver')}</Button>
    </div>
  );
}

export function RevokeCertificate({ id }: { id: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const { run, pending } = useAction(revokeCertificateAction, { successMessage: t('comp.cert.revoked') });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm" variant="danger">{t('comp.cert.revoke')}</Button></DialogTrigger>
      <Modal title={t('comp.cert.revoke')} closeLabel={t('common.close')}>
        <form className="flex flex-col gap-4" onSubmit={async (e) => {
          e.preventDefault();
          if ((await run({ id, reason: String(new FormData(e.currentTarget).get('reason')) })).ok) {
            setOpen(false);
            router.refresh();
          }
        }}>
          <Field label={t('common.reason')} htmlFor="rv-reason" required><Textarea id="rv-reason" name="reason" required minLength={3} /></Field>
          <div className="flex justify-end"><Button type="submit" variant="danger" disabled={pending}>{t('comp.cert.revoke')}</Button></div>
        </form>
      </Modal>
    </Dialog>
  );
}

/* ───────────── KPIs ───────────── */

export function KpiDefinitionForm({ indicators, initial, cycleType }: { indicators: { key: string; label: string }[]; initial: Record<string, number>; cycleType: string }) {
  const t = useTranslations('comp.kpi');
  const router = useRouter();
  const toast = useToast();
  const [w, setW] = React.useState<Record<string, number>>(initial);
  const [type, setType] = React.useState(cycleType);
  const { run, pending } = useAction(saveKpiDefinitionAction);
  const sum = Object.values(w).reduce((s, x) => s + (x || 0), 0);
  return (
    <form className="flex flex-col gap-3" onSubmit={async (e) => {
      e.preventDefault();
      const r = await run({ cycleType: type as never, indicators: indicators.filter((i) => (w[i.key] ?? 0) > 0).map((i) => ({ key: i.key as never, weight: w[i.key] })) });
      if (r.ok) {
        toast('success', t('saved', { n: r.data.version }));
        router.refresh();
      }
    }}>
      <ul className="flex flex-col gap-2">
        {indicators.map((i) => (
          <li key={i.key} className="flex items-center gap-3">
            <label htmlFor={`kw-${i.key}`} className="flex-1 text-small">{i.label}</label>
            <Input id={`kw-${i.key}`} type="number" min={0} max={100} step={1} value={w[i.key] ?? 0} onChange={(e) => setW((x) => ({ ...x, [i.key]: Math.round(Number(e.target.value) || 0) }))} className="w-24" dir="ltr" />
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-end gap-3 justify-between">
        <Field label={t('cycleType')} htmlFor="k-type"><Select id="k-type" value={type} onChange={(e) => setType(e.target.value)}>{(['MONTHLY', 'QUARTERLY', 'TERM'] as const).map((x) => <option key={x} value={x}>{t(`types.${x}`)}</option>)}</Select></Field>
        <span className={`font-semibold num ${sum === 100 ? 'text-success' : 'text-danger'}`}>{t('sum', { sum })}</span>
        <Button type="submit" disabled={pending || sum !== 100}>{t('save')}</Button>
      </div>
    </form>
  );
}

export function CreateCycleForm() {
  const t = useTranslations();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const { run, pending } = useAction(createKpiCycleAction, { successMessage: t('comp.kpi.created') });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm"><Plus />{t('comp.kpi.newCycle')}</Button></DialogTrigger>
      <Modal title={t('comp.kpi.newCycle')} closeLabel={t('common.close')}>
        <form className="flex flex-col gap-4" onSubmit={async (e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          if ((await run({ name: String(fd.get('name')), startDate: new Date(String(fd.get('start'))), endDate: new Date(`${fd.get('end')}T23:59:59`) })).ok) {
            setOpen(false);
            router.refresh();
          }
        }}>
          <Field label={t('comp.kpi.name')} htmlFor="kc-name" required><Input id="kc-name" name="name" required minLength={2} /></Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label={t('comp.kpi.start')} htmlFor="kc-s" required><Input id="kc-s" name="start" type="date" dir="ltr" required /></Field>
            <Field label={t('comp.kpi.end')} htmlFor="kc-e" required><Input id="kc-e" name="end" type="date" dir="ltr" required /></Field>
          </div>
          <div className="flex justify-end"><Button type="submit" disabled={pending}>{t('common.save')}</Button></div>
        </form>
      </Modal>
    </Dialog>
  );
}

export function CycleActions({ cycleId, status }: { cycleId: string; status: string }) {
  const t = useTranslations('comp.kpi');
  const router = useRouter();
  const c = useAction(calculateKpiCycleAction, { successMessage: t('calculating') });
  const p = useAction(publishKpiCycleAction, { successMessage: t('published') });
  const [job, setJob] = useJob();
  React.useEffect(() => {
    if (job?.status === 'DONE') router.refresh();
  }, [job?.status, router]);
  if (status === 'PUBLISHED') return null;
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="secondary" disabled={c.pending || (!!job && job.status !== 'DONE')} onClick={async () => {
        const r = await c.run({ cycleId });
        if (r.ok) setJob({ id: r.data.jobId, status: 'QUEUED', progress: 0 });
      }}><RefreshCw />{job && job.status !== 'DONE' ? `${job.progress}%` : t('calculate')}</Button>
      {status === 'CALCULATED' ? <Button size="sm" disabled={p.pending} onClick={async () => (await p.run({ cycleId })).ok && router.refresh()}><Send />{t('publish')}</Button> : null}
    </div>
  );
}

export function HeadReviewForm({ resultId, initial }: { resultId: string; initial?: { preparation: number; delivery: number; engagement: number; management: number } | null }) {
  const t = useTranslations('comp.kpi');
  const router = useRouter();
  const { run, pending } = useAction(saveHeadReviewAction, { successMessage: t('reviewSaved') });
  const parts = ['preparation', 'delivery', 'engagement', 'management'] as const;
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const p = Object.fromEntries(parts.map((k) => [k, Number(fd.get(k))])) as Record<(typeof parts)[number], number>;
      if ((await run({ resultId, parts: p, notes: String(fd.get('notes') ?? '') || undefined })).ok) router.refresh();
    }}>
      {parts.map((k) => (
        <Field key={k} label={`${t(`parts.${k}`)} /25`} htmlFor={`hr-${resultId}-${k}`} className="w-28"><Input id={`hr-${resultId}-${k}`} name={k} type="number" min={0} max={25} step={1} defaultValue={initial?.[k] ?? ''} required dir="ltr" /></Field>
      ))}
      <Field label={t('notes')} htmlFor={`hr-${resultId}-n`} className="flex-1 min-w-40"><Input id={`hr-${resultId}-n`} name="notes" /></Field>
      <Button type="submit" size="md" disabled={pending}>{t('review')}</Button>
    </form>
  );
}

/* ───────────── surveys ───────────── */

type SQ = { id: string; type: 'RATING' | 'COMMENT'; textAr: string; textEn: string };
export function SurveyTemplateForm() {
  const t = useTranslations();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [qs, setQs] = React.useState<SQ[]>([{ id: 'q1', type: 'RATING', textAr: '', textEn: '' }]);
  const { run, pending } = useAction(saveSurveyTemplateAction, { successMessage: t('comp.survey.saved') });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm"><Plus />{t('comp.survey.newTemplate')}</Button></DialogTrigger>
      <Modal title={t('comp.survey.newTemplate')} closeLabel={t('common.close')} className="max-w-[680px]">
        <form className="flex flex-col gap-4" onSubmit={async (e) => {
          e.preventDefault();
          if ((await run({ title: String(new FormData(e.currentTarget).get('title')), isActive: true, questions: qs })).ok) {
            setOpen(false);
            router.refresh();
          }
        }}>
          <Field label={t('comp.kpi.name')} htmlFor="st-title" required><Input id="st-title" name="title" required minLength={2} /></Field>
          {qs.map((q, i) => (
            <fieldset key={q.id} className="border border-border rounded-md p-3 flex flex-col gap-2">
              <div className="flex gap-2 items-center">
                <Select aria-label={t('comp.survey.question')} value={q.type} onChange={(e) => setQs((xs) => xs.map((x, j) => (j === i ? { ...x, type: e.target.value as SQ['type'] } : x)))} className="w-44">
                  <option value="RATING">{t('comp.survey.rating')}</option>
                  <option value="COMMENT">{t('comp.survey.comment')}</option>
                </Select>
                <span className="flex-1" />
                {qs.length > 1 ? <Button type="button" size="icon" variant="subtle" aria-label={t('acad.exam.remove')} onClick={() => setQs((xs) => xs.filter((_, j) => j !== i))}><Trash2 /></Button> : null}
              </div>
              <Input aria-label={t('common.nameAr')} placeholder={t('common.nameAr')} value={q.textAr} required onChange={(e) => setQs((xs) => xs.map((x, j) => (j === i ? { ...x, textAr: e.target.value } : x)))} />
              <Input aria-label={t('common.nameEn')} placeholder={t('common.nameEn')} value={q.textEn} required dir="ltr" onChange={(e) => setQs((xs) => xs.map((x, j) => (j === i ? { ...x, textEn: e.target.value } : x)))} />
            </fieldset>
          ))}
          {qs.length < 15 ? <Button type="button" variant="secondary" size="sm" onClick={() => setQs((xs) => [...xs, { id: `q${Date.now().toString(36).slice(-6)}`, type: 'RATING', textAr: '', textEn: '' }])}><Plus />{t('comp.survey.addQuestion')}</Button> : null}
          <div className="flex justify-end"><Button type="submit" disabled={pending}>{t('common.save')}</Button></div>
        </form>
      </Modal>
    </Dialog>
  );
}

export function CreateRoundForm({ templates, groups }: { templates: { id: string; label: string }[]; groups: { id: string; label: string }[] }) {
  const t = useTranslations();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const { run, pending } = useAction(createSurveyRoundAction, { successMessage: t('comp.survey.roundCreated') });
  if (!templates.length || !groups.length) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm" variant="secondary"><Plus />{t('comp.survey.newRound')}</Button></DialogTrigger>
      <Modal title={t('comp.survey.newRound')} closeLabel={t('common.close')}>
        <form className="flex flex-col gap-4" onSubmit={async (e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          if ((await run({ templateId: String(fd.get('template')), groupId: String(fd.get('group')), opensAt: new Date(String(fd.get('opens'))), closesAt: new Date(String(fd.get('closes'))) })).ok) {
            setOpen(false);
            router.refresh();
          }
        }}>
          <Field label={t('comp.survey.template')} htmlFor="sr-t"><Select id="sr-t" name="template">{templates.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</Select></Field>
          <Field label={t('comp.survey.group')} htmlFor="sr-g"><Select id="sr-g" name="group">{groups.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</Select></Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label={t('comp.survey.opens')} htmlFor="sr-o" required><Input id="sr-o" name="opens" type="datetime-local" dir="ltr" required /></Field>
            <Field label={t('comp.survey.closes')} htmlFor="sr-c" required><Input id="sr-c" name="closes" type="datetime-local" dir="ltr" required /></Field>
          </div>
          <div className="flex justify-end"><Button type="submit" disabled={pending}>{t('common.save')}</Button></div>
        </form>
      </Modal>
    </Dialog>
  );
}

export function SurveyFill({ roundId, questions, locale }: { roundId: string; questions: SQ[]; locale: string }) {
  const t = useTranslations('comp.survey');
  const router = useRouter();
  const [a, setA] = React.useState<Record<string, number | string>>({});
  const { run, pending } = useAction(submitSurveyAction, { successMessage: t('thanks') });
  const ready = questions.filter((q) => q.type === 'RATING').every((q) => typeof a[q.id] === 'number');
  return (
    <form className="flex flex-col gap-4" onSubmit={async (e) => {
      e.preventDefault();
      if ((await run({ roundId, answers: a })).ok) router.refresh();
    }}>
      {questions.map((q) => (
        <div key={q.id} className="flex flex-col gap-2">
          <span className="font-medium">{locale === 'ar' ? q.textAr : q.textEn}</span>
          {q.type === 'RATING' ? (
            <div role="radiogroup" aria-label={locale === 'ar' ? q.textAr : q.textEn} className="flex gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={a[q.id] === n} onClick={() => setA((x) => ({ ...x, [q.id]: n }))} className={`size-11 rounded-md border font-bold num ${a[q.id] === n ? 'bg-primary-600 text-white border-primary-600' : 'border-border-strong'}`}>{n}</button>
              ))}
            </div>
          ) : (
            <Textarea aria-label={locale === 'ar' ? q.textAr : q.textEn} maxLength={1000} onChange={(e) => setA((x) => ({ ...x, [q.id]: e.target.value }))} className="min-h-16" />
          )}
        </div>
      ))}
      <p className="text-caption text-muted">{t('anon')}</p>
      <div className="flex justify-end"><Button type="submit" disabled={pending || !ready}><Send />{t('submit')}</Button></div>
    </form>
  );
}

/* ───────────── announcements ───────────── */

export function AnnouncementForm({ canPin, roles, branches, groups, groupRequired }: { canPin: boolean; roles: { id: string; label: string }[]; branches: { id: string; label: string }[]; groups: { id: string; label: string }[]; groupRequired?: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = React.useState(false);
  const { run, pending } = useAction(createAnnouncementAction);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm"><Plus />{t('comp.ann.new')}</Button></DialogTrigger>
      <Modal title={t('comp.ann.new')} closeLabel={t('common.close')}>
        <form className="flex flex-col gap-4" onSubmit={async (e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const pick = (k: string) => { const v = String(fd.get(k) ?? ''); return v ? [v] : undefined; };
          const r = await run({ title: String(fd.get('title')), body: String(fd.get('body')), pinned: fd.get('pinned') === 'on', audience: { roles: pick('role') as never, branchIds: pick('branch'), groupIds: pick('group') } });
          if (r.ok) {
            toast('success', t('comp.ann.sent', { count: r.data.recipients }));
            setOpen(false);
            router.refresh();
          }
        }}>
          <Field label={t('comp.ann.titleLabel')} htmlFor="an-t" required><Input id="an-t" name="title" required minLength={2} maxLength={160} /></Field>
          <Field label={t('comp.ann.body')} htmlFor="an-b" required><Textarea id="an-b" name="body" required minLength={2} className="min-h-24" /></Field>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {roles.length ? <Field label={t('comp.ann.roles')} htmlFor="an-r"><Select id="an-r" name="role" defaultValue=""><option value="">{t('comp.ann.allRoles')}</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</Select></Field> : null}
            {branches.length ? <Field label={t('comp.ann.branch')} htmlFor="an-br"><Select id="an-br" name="branch" defaultValue=""><option value="">{t('comp.ann.allBranches')}</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</Select></Field> : null}
            {groups.length ? <Field label={t('comp.ann.group')} htmlFor="an-g" required={groupRequired}><Select id="an-g" name="group" defaultValue={groupRequired ? groups[0]?.id : ''} required={groupRequired}>{groupRequired ? null : <option value="">{t('comp.rep.any')}</option>}{groups.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}</Select></Field> : null}
          </div>
          {canPin ? <label className="flex items-center gap-2 text-small"><input type="checkbox" name="pinned" className="size-4" />{t('comp.ann.pinned')}</label> : null}
          <div className="flex justify-end"><Button type="submit" disabled={pending}><Send />{t('comp.ann.send')}</Button></div>
        </form>
      </Modal>
    </Dialog>
  );
}
