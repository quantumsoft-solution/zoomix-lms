'use client';
import * as React from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Paperclip, Plus, Trash2, Send, Check, Undo2, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { Dialog, DialogTrigger, Modal } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { useAction, useIdempotencyKey } from '@/components/forms/use-action';
import { withBase } from '@/lib/paths';
import {
  amendGradeAction, contentUrlAction, decideBatchAction, decideFinalProjectAction, evaluateFinalProjectAction, gradeEssaysAction, gradeSubmissionAction, markViewedAction,
  openDirectThreadAction, openGroupThreadAction, publishAssignmentAction, publishExamAction, reviewContentAction, saveAssignmentAction, saveContentAction, saveExamAction,
  sendMessageAction, startAttemptAction, submitAssignmentAction, submitBatchAction, submitContentAction, submitFinalProjectAction,
} from '@/app/[locale]/app/academic-actions';

export type FileRef = { key: string; name: string; size: number; mime: string };

/* ───────────── upload ───────────── */

export function UploadField({ purpose, value, onChange, maxMb, id }: { purpose: 'content' | 'submissions'; value: FileRef | null; onChange: (f: FileRef | null) => void; maxMb: number; id: string }) {
  const t = useTranslations('acad.upload');
  const toast = useToast();
  const [busy, setBusy] = React.useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="flex items-center gap-2 h-10 px-3 rounded-md border border-dashed border-border-strong bg-surface-2 cursor-pointer text-small">
        <Paperclip className="size-4 text-muted" />
        <span className="truncate flex-1">{busy ? t('uploading') : value ? value.name : t('choose')}</span>
        {value ? <Check className="size-4 text-success" /> : null}
      </label>
      <input
        id={id}
        type="file"
        className="sr-only"
        disabled={busy}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          if (f.size > maxMb * 1024 * 1024) return toast('danger', t('hint', { mb: maxMb }));
          setBusy(true);
          try {
            const fd = new FormData();
            fd.set('file', f);
            const r = await fetch(withBase(`/api/uploads?purpose=${purpose}`), { method: 'POST', body: fd });
            if (!r.ok) throw new Error(String(r.status));
            onChange((await r.json()) as FileRef);
            toast('success', t('uploaded'));
          } catch {
            toast('danger', t('failed'));
            onChange(null);
          } finally {
            setBusy(false);
          }
        }}
      />
      <p className="text-caption text-muted">{t('hint', { mb: maxMb })}</p>
    </div>
  );
}

/* ───────────── content ───────────── */

export function ContentForm({ groupId, plans, maxMb }: { groupId: string; plans: { id: string; label: string }[]; maxMb: number }) {
  const t = useTranslations();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [type, setType] = React.useState<'FILE' | 'SLIDES' | 'VIDEO' | 'LINK' | 'RECORDING'>('FILE');
  const [mode, setMode] = React.useState<'ON_APPROVAL' | 'AT_DATE' | 'ON_SESSION'>('ON_APPROVAL');
  const [file, setFile] = React.useState<FileRef | null>(null);
  const { run, pending } = useAction(saveContentAction, { successMessage: t('acad.content.saved') });
  const needsUrl = type === 'VIDEO' || type === 'LINK' || type === 'RECORDING';
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm"><Plus />{t('acad.content.add')}</Button></DialogTrigger>
      <Modal title={t('acad.content.add')} closeLabel={t('common.close')}>
        <form
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const r = await run({
              groupId, type, title: String(fd.get('title')), description: String(fd.get('description') ?? '') || undefined,
              sessionPlanId: String(fd.get('sessionPlanId') ?? '') || null, url: needsUrl ? String(fd.get('url')) : null, file: needsUrl ? null : file,
              releaseMode: mode, releaseAt: mode === 'AT_DATE' ? new Date(String(fd.get('releaseAt'))) : null,
            });
            if (r.ok) {
              setOpen(false);
              setFile(null);
              router.refresh();
            }
          }}
        >
          <Field label={t('acad.content.type')} htmlFor="ct-type">
            <Select id="ct-type" value={type} onChange={(e) => setType(e.target.value as typeof type)}>
              {(['FILE', 'SLIDES', 'VIDEO', 'LINK', 'RECORDING'] as const).map((x) => <option key={x} value={x}>{t(`acad.content.types.${x}`)}</option>)}
            </Select>
          </Field>
          <Field label={t('acad.content.titleLabel')} htmlFor="ct-title" required><Input id="ct-title" name="title" required minLength={2} maxLength={160} /></Field>
          <Field label={t('acad.content.session')} htmlFor="ct-plan">
            <Select id="ct-plan" name="sessionPlanId" defaultValue="">
              <option value="">{t('acad.content.noSession')}</option>
              {plans.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </Select>
          </Field>
          {needsUrl ? (
            <Field label={t('acad.content.url')} htmlFor="ct-url" required><Input id="ct-url" name="url" type="url" dir="ltr" required /></Field>
          ) : (
            <Field label={t('acad.content.file')} required><UploadField id="ct-file" purpose="content" value={file} onChange={setFile} maxMb={maxMb} /></Field>
          )}
          <Field label={t('acad.content.description')} htmlFor="ct-desc"><Textarea id="ct-desc" name="description" maxLength={2000} className="min-h-16" /></Field>
          <Field label={t('acad.content.release')} htmlFor="ct-mode">
            <Select id="ct-mode" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
              {(['ON_APPROVAL', 'AT_DATE', 'ON_SESSION'] as const).map((x) => <option key={x} value={x}>{t(`acad.content.modes.${x}`)}</option>)}
            </Select>
          </Field>
          {mode === 'AT_DATE' ? <Field label={t('acad.content.releaseAt')} htmlFor="ct-at" required><Input id="ct-at" name="releaseAt" type="datetime-local" dir="ltr" required /></Field> : null}
          <div className="flex justify-end gap-2.5"><Button type="submit" disabled={pending || (!needsUrl && !file)}>{t('common.save')}</Button></div>
        </form>
      </Modal>
    </Dialog>
  );
}

export function SubmitContentButton({ id }: { id: string }) {
  const t = useTranslations('acad.content');
  const router = useRouter();
  const { run, pending } = useAction(submitContentAction, { successMessage: t('submitted') });
  return <Button size="sm" variant="secondary" disabled={pending} onClick={async () => (await run({ id })).ok && router.refresh()}><Send />{t('submit')}</Button>;
}

/** Opens a file (signed 5-min URL) or link; counts the view for students. */
export function OpenContentButton({ id, url, hasFile, label }: { id: string; url: string | null; hasFile: boolean; label: string }) {
  const urlRun = useAction(contentUrlAction);
  const viewRun = useAction(markViewedAction);
  const router = useRouter();
  return (
    <Button
      size="sm"
      variant="secondary"
      disabled={urlRun.pending}
      onClick={async () => {
        if (hasFile) {
          const r = await urlRun.run({ id });
          if (r.ok) window.open(r.data, '_blank', 'noopener');
        } else if (url) {
          window.open(url, '_blank', 'noopener');
          await viewRun.run({ id });
        }
        router.refresh();
      }}
    >
      <ExternalLink />{label}
    </Button>
  );
}

/* ───────────── decisions (head) ───────────── */

type DecideKind = 'content' | 'batch' | 'fp';
export function DecisionControls({ kind, id }: { kind: DecideKind; id: string }) {
  const t = useTranslations('acad.appr');
  const router = useRouter();
  const [comment, setComment] = React.useState('');
  const c = useAction(reviewContentAction);
  const b = useAction(decideBatchAction);
  const f = useAction(decideFinalProjectAction);
  const pending = c.pending || b.pending || f.pending;
  const toast = useToast();
  const decide = async (approve: boolean) => {
    const cm = comment.trim() || undefined;
    const r = kind === 'content' ? await c.run({ id, approve, comment: cm }) : kind === 'batch' ? await b.run({ batchId: id, approve, comment: cm }) : await f.run({ submissionId: id, approve, comment: cm });
    if (r.ok) {
      toast('success', approve ? t('approved') : t('rejected'));
      router.refresh();
    }
  };
  return (
    <div className="flex flex-col gap-2 mt-3">
      <Textarea aria-label={t('comment')} placeholder={t('comment')} value={comment} onChange={(e) => setComment(e.target.value)} className="min-h-12" maxLength={1000} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="secondary" disabled={pending || comment.trim().length < 2} onClick={() => decide(false)}><Undo2 />{t('reject')}</Button>
        <Button size="sm" disabled={pending} onClick={() => decide(true)}><Check />{t('approve')}</Button>
      </div>
    </div>
  );
}

export function ApproveAllContent({ ids }: { ids: string[] }) {
  const t = useTranslations('acad.appr');
  const router = useRouter();
  const { run, pending } = useAction(reviewContentAction);
  if (ids.length < 2) return null;
  return (
    <Button size="sm" variant="secondary" disabled={pending} onClick={async () => {
      for (const id of ids) await run({ id, approve: true });
      router.refresh();
    }}><Check />{t('approveAll', { count: ids.length })}</Button>
  );
}

/* ───────────── assignments ───────────── */

export function AssignmentForm({ groupId, components }: { groupId: string; components: { key: string; label: string }[] }) {
  const t = useTranslations();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [allowLate, setAllowLate] = React.useState(false);
  const { run, pending } = useAction(saveAssignmentAction, { successMessage: t('acad.asg.created') });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm"><Plus />{t('acad.asg.add')}</Button></DialogTrigger>
      <Modal title={t('acad.asg.add')} closeLabel={t('common.close')}>
        <form className="flex flex-col gap-4" onSubmit={async (e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const r = await run({ groupId, title: String(fd.get('title')), instructions: String(fd.get('instructions')), dueAt: new Date(String(fd.get('dueAt'))), maxScore: Number(fd.get('maxScore')), allowLate, latePenaltyPercent: allowLate ? Number(fd.get('latePenalty') || 0) : 0, gradeComponentKey: String(fd.get('component')) });
          if (r.ok) {
            setOpen(false);
            router.refresh();
          }
        }}>
          <Field label={t('acad.content.titleLabel')} htmlFor="as-title" required><Input id="as-title" name="title" required minLength={2} maxLength={160} /></Field>
          <Field label={t('acad.asg.instructions')} htmlFor="as-ins" required><Textarea id="as-ins" name="instructions" required minLength={2} className="min-h-24" /></Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label={t('acad.asg.due')} htmlFor="as-due" required><Input id="as-due" name="dueAt" type="datetime-local" dir="ltr" required /></Field>
            <Field label={t('acad.asg.maxScore')} htmlFor="as-max" required><Input id="as-max" name="maxScore" type="number" min={1} max={1000} defaultValue={10} dir="ltr" required /></Field>
          </div>
          <Field label={t('acad.asg.component')} htmlFor="as-comp">
            <Select id="as-comp" name="component">{components.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</Select>
          </Field>
          <label className="flex items-center gap-2 text-small"><input type="checkbox" checked={allowLate} onChange={(e) => setAllowLate(e.target.checked)} className="size-4" />{t('acad.asg.allowLate')}</label>
          {allowLate ? <Field label={t('acad.asg.latePenalty')} htmlFor="as-pen"><Input id="as-pen" name="latePenalty" type="number" min={0} max={100} defaultValue={10} dir="ltr" /></Field> : null}
          <div className="flex justify-end"><Button type="submit" disabled={pending}>{t('common.save')}</Button></div>
        </form>
      </Modal>
    </Dialog>
  );
}

export function PublishButton({ kind, id }: { kind: 'assignment' | 'exam'; id: string }) {
  const t = useTranslations('acad.asg');
  const router = useRouter();
  const a = useAction(publishAssignmentAction, { successMessage: t('published') });
  const e = useAction(publishExamAction, { successMessage: t('published') });
  return <Button size="sm" variant="secondary" disabled={a.pending || e.pending} onClick={async () => ((kind === 'assignment' ? await a.run({ id }) : await e.run({ id })).ok ? router.refresh() : null)}><Send />{t('publish')}</Button>;
}

export function GradeSubmissionForm({ submissionId, maxScore, score, feedback }: { submissionId: string; maxScore: number; score: number | null; feedback: string | null }) {
  const t = useTranslations('acad.asg');
  const router = useRouter();
  const { run, pending } = useAction(gradeSubmissionAction, { successMessage: t('graded') });
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      if ((await run({ submissionId, score: Number(fd.get('score')), feedback: String(fd.get('feedback') ?? '') || undefined })).ok) router.refresh();
    }}>
      <Field label={`${t('score')} / ${maxScore}`} htmlFor={`gs-${submissionId}`} className="w-28"><Input id={`gs-${submissionId}`} name="score" type="number" step="0.5" min={0} max={maxScore} defaultValue={score ?? ''} dir="ltr" required /></Field>
      <Field label={t('feedback')} htmlFor={`gf-${submissionId}`} className="flex-1 min-w-48"><Input id={`gf-${submissionId}`} name="feedback" defaultValue={feedback ?? ''} maxLength={3000} /></Field>
      <Button type="submit" size="md" disabled={pending}>{t('grade')}</Button>
    </form>
  );
}

export function StudentSubmitForm({ assignmentId, maxMb, resubmit }: { assignmentId: string; maxMb: number; resubmit: boolean }) {
  const t = useTranslations('acad.asg');
  const router = useRouter();
  const [file, setFile] = React.useState<FileRef | null>(null);
  const { key, renew } = useIdempotencyKey();
  const { run, pending } = useAction(submitAssignmentAction, { successMessage: t('submittedOk') });
  return (
    <form className="flex flex-col gap-4" onSubmit={async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const r = await run({ assignmentId, text: String(fd.get('text') ?? '') || undefined, link: String(fd.get('link') ?? '') || undefined, files: file ? [file] : [], idempotencyKey: key });
      if (r.ok) {
        renew();
        router.refresh();
      }
    }}>
      <Field label={t('text')} htmlFor="sa-text"><Textarea id="sa-text" name="text" className="min-h-28" maxLength={10000} /></Field>
      <Field label={t('link')} htmlFor="sa-link"><Input id="sa-link" name="link" type="url" dir="ltr" /></Field>
      <UploadField id="sa-file" purpose="submissions" value={file} onChange={setFile} maxMb={maxMb} />
      <div className="flex justify-end"><Button type="submit" disabled={pending}><Send />{resubmit ? t('resubmit') : t('submit')}</Button></div>
    </form>
  );
}

/* ───────────── exams ───────────── */

type QType = 'MCQ_SINGLE' | 'MCQ_MULTI' | 'TRUE_FALSE' | 'SHORT' | 'ESSAY';
interface QDraft { type: QType; text: string; options: string[]; correct: number[]; tf: boolean; accepted: string; points: number }
const blankQ = (): QDraft => ({ type: 'MCQ_SINGLE', text: '', options: ['', ''], correct: [0], tf: true, accepted: '', points: 1 });

export function ExamBuilder({ groupId, components }: { groupId: string; components: { key: string; label: string }[] }) {
  const t = useTranslations();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [qs, setQs] = React.useState<QDraft[]>([blankQ()]);
  const [shuffle, setShuffle] = React.useState(true);
  const { run, pending } = useAction(saveExamAction, { successMessage: t('acad.exam.created') });
  const upd = (i: number, patch: Partial<QDraft>) => setQs((xs) => xs.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const toPayload = (q: QDraft) => {
    const options = q.options.map((text, i) => ({ id: String.fromCharCode(97 + i), text }));
    switch (q.type) {
      case 'MCQ_SINGLE': return { type: q.type, text: q.text, options, correct: options[q.correct[0] ?? 0]?.id ?? 'a', points: q.points };
      case 'MCQ_MULTI': return { type: q.type, text: q.text, options, correct: q.correct.map((i) => options[i].id), points: q.points };
      case 'TRUE_FALSE': return { type: q.type, text: q.text, correct: q.tf, points: q.points };
      case 'SHORT': return { type: q.type, text: q.text, correct: q.accepted.split('\n').map((s) => s.trim()).filter(Boolean), points: q.points };
      default: return { type: q.type, text: q.text, correct: null, points: q.points };
    }
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm"><Plus />{t('acad.exam.add')}</Button></DialogTrigger>
      <Modal title={t('acad.exam.add')} closeLabel={t('common.close')} className="max-w-[720px]">
        <form className="flex flex-col gap-4" onSubmit={async (e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const r = await run({ groupId, title: String(fd.get('title')), instructions: String(fd.get('instructions') ?? '') || undefined, opensAt: new Date(String(fd.get('opensAt'))), closesAt: new Date(String(fd.get('closesAt'))), durationMinutes: Number(fd.get('duration')), attempts: Number(fd.get('attempts')), shuffle, gradeComponentKey: String(fd.get('component')), questions: qs.map(toPayload) });
          if (r.ok) {
            setOpen(false);
            setQs([blankQ()]);
            router.refresh();
          }
        }}>
          <Field label={t('acad.content.titleLabel')} htmlFor="ex-title" required><Input id="ex-title" name="title" required minLength={2} /></Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label={t('acad.exam.opens')} htmlFor="ex-open" required><Input id="ex-open" name="opensAt" type="datetime-local" dir="ltr" required /></Field>
            <Field label={t('acad.exam.closes')} htmlFor="ex-close" required><Input id="ex-close" name="closesAt" type="datetime-local" dir="ltr" required /></Field>
            <Field label={t('acad.exam.duration')} htmlFor="ex-dur" required><Input id="ex-dur" name="duration" type="number" min={1} max={600} defaultValue={30} dir="ltr" /></Field>
            <Field label={t('acad.exam.attempts')} htmlFor="ex-att" required><Input id="ex-att" name="attempts" type="number" min={1} max={10} defaultValue={1} dir="ltr" /></Field>
          </div>
          <Field label={t('acad.asg.component')} htmlFor="ex-comp"><Select id="ex-comp" name="component">{components.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</Select></Field>
          <label className="flex items-center gap-2 text-small"><input type="checkbox" checked={shuffle} onChange={(e) => setShuffle(e.target.checked)} className="size-4" />{t('acad.exam.shuffle')}</label>
          <h3 className="font-semibold">{t('acad.exam.questions')}</h3>
          {qs.map((q, i) => (
            <fieldset key={i} className="border border-border rounded-md p-3 flex flex-col gap-3">
              <div className="flex flex-wrap gap-2 items-end">
                <Field label={t('acad.exam.question')} htmlFor={`q-type-${i}`} className="flex-1 min-w-40">
                  <Select id={`q-type-${i}`} value={q.type} onChange={(e) => upd(i, { type: e.target.value as QType, correct: [0] })}>
                    {(['MCQ_SINGLE', 'MCQ_MULTI', 'TRUE_FALSE', 'SHORT', 'ESSAY'] as const).map((x) => <option key={x} value={x}>{t(`acad.exam.types.${x}`)}</option>)}
                  </Select>
                </Field>
                <Field label={t('acad.exam.points')} htmlFor={`q-pts-${i}`} className="w-24"><Input id={`q-pts-${i}`} type="number" min={1} step={1} value={q.points} onChange={(e) => upd(i, { points: Number(e.target.value) })} dir="ltr" /></Field>
                {qs.length > 1 ? <Button type="button" variant="subtle" size="icon" aria-label={t('acad.exam.remove')} onClick={() => setQs((xs) => xs.filter((_, j) => j !== i))}><Trash2 /></Button> : null}
              </div>
              <Textarea aria-label={t('acad.exam.question')} value={q.text} onChange={(e) => upd(i, { text: e.target.value })} required className="min-h-14" />
              {q.type === 'MCQ_SINGLE' || q.type === 'MCQ_MULTI' ? (
                <div className="flex flex-col gap-2">
                  {q.options.map((o, k) => (
                    <div key={k} className="flex items-center gap-2">
                      <input type={q.type === 'MCQ_SINGLE' ? 'radio' : 'checkbox'} name={`q-c-${i}`} aria-label={t('acad.exam.rightAnswer')} checked={q.correct.includes(k)} onChange={(e) => upd(i, { correct: q.type === 'MCQ_SINGLE' ? [k] : e.target.checked ? [...q.correct, k] : q.correct.filter((x) => x !== k) })} className="size-4" />
                      <Input aria-label={t('acad.exam.option', { n: k + 1 })} placeholder={t('acad.exam.option', { n: k + 1 })} value={o} required onChange={(e) => upd(i, { options: q.options.map((x, j) => (j === k ? e.target.value : x)) })} />
                    </div>
                  ))}
                  {q.options.length < 8 ? <Button type="button" variant="ghost" size="sm" onClick={() => upd(i, { options: [...q.options, ''] })}><Plus />{t('acad.exam.option', { n: q.options.length + 1 })}</Button> : null}
                </div>
              ) : q.type === 'TRUE_FALSE' ? (
                <Select aria-label={t('acad.exam.rightAnswer')} value={q.tf ? 't' : 'f'} onChange={(e) => upd(i, { tf: e.target.value === 't' })}><option value="t">{t('acad.exam.true')}</option><option value="f">{t('acad.exam.false')}</option></Select>
              ) : q.type === 'SHORT' ? (
                <Textarea aria-label={t('acad.exam.acceptedAnswers')} placeholder={t('acad.exam.acceptedAnswers')} value={q.accepted} onChange={(e) => upd(i, { accepted: e.target.value })} required className="min-h-14" />
              ) : null}
            </fieldset>
          ))}
          <Button type="button" variant="secondary" size="sm" onClick={() => setQs((xs) => [...xs, blankQ()])}><Plus />{t('acad.exam.addQuestion')}</Button>
          <div className="flex justify-end"><Button type="submit" disabled={pending}>{t('common.save')}</Button></div>
        </form>
      </Modal>
    </Dialog>
  );
}

export function StartExamButton({ examId, base, label }: { examId: string; base: string; label: string }) {
  const router = useRouter();
  const { run, pending } = useAction(startAttemptAction);
  return <Button size="sm" disabled={pending} onClick={async () => {
    const r = await run({ examId });
    if (r.ok) router.push(`${base}/exams/${r.data.attemptId}`);
  }}>{label}</Button>;
}

export function EssayGrader({ attemptId, items }: { attemptId: string; items: { answerId: string; question: string; answer: string; max: number }[] }) {
  const t = useTranslations('acad.exam');
  const router = useRouter();
  const { run, pending } = useAction(gradeEssaysAction, { successMessage: t('essayGraded') });
  return (
    <form className="flex flex-col gap-3" onSubmit={async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      if ((await run({ attemptId, scores: items.map((x) => ({ answerId: x.answerId, points: Number(fd.get(`p-${x.answerId}`)), feedback: String(fd.get(`f-${x.answerId}`) ?? '') || undefined })) })).ok) router.refresh();
    }}>
      {items.map((x) => (
        <div key={x.answerId} className="border border-border rounded-md p-3 flex flex-col gap-2">
          <b className="font-semibold">{x.question}</b>
          <p className="whitespace-pre-wrap text-small bg-surface-2 rounded-md p-2">{x.answer || t('noAnswer')}</p>
          <div className="flex flex-wrap gap-2">
            <Input name={`p-${x.answerId}`} aria-label={t('points')} type="number" step="0.5" min={0} max={x.max} required className="w-24" dir="ltr" placeholder={`/ ${x.max}`} />
            <Input name={`f-${x.answerId}`} aria-label="feedback" className="flex-1 min-w-40" />
          </div>
        </div>
      ))}
      <div className="flex justify-end"><Button type="submit" disabled={pending}>{t('gradeEssays')}</Button></div>
    </form>
  );
}

/* ───────────── grades ───────────── */

export function SubmitBatchButton({ groupId, sourceType, sourceId, title }: { groupId: string; sourceType: 'ASSIGNMENT' | 'EXAM' | 'MANUAL' | 'FINAL_PROJECT'; sourceId: string; title: string }) {
  const t = useTranslations('acad.gb');
  const router = useRouter();
  const { run, pending } = useAction(submitBatchAction, { successMessage: t('submitted') });
  return <Button size="sm" variant="ghost" disabled={pending} onClick={async () => (await run({ groupId, sourceType, sourceId, title })).ok && router.refresh()}><Send />{t('submit')}</Button>;
}

export function AmendGradeButton({ entryId, version, score }: { entryId: string; version: number; score: number }) {
  const t = useTranslations();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const { run, pending } = useAction(amendGradeAction, { successMessage: t('acad.gb.amendDone') });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><button type="button" className="underline decoration-dotted num cursor-pointer" aria-label={t('acad.gb.amend')}>{score}</button></DialogTrigger>
      <Modal title={t('acad.gb.amend')} closeLabel={t('common.close')}>
        <form className="flex flex-col gap-4" onSubmit={async (e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          if ((await run({ entryId, version, scorePercent: Number(fd.get('score')), reason: String(fd.get('reason')) })).ok) {
            setOpen(false);
            router.refresh();
          }
        }}>
          <Field label={t('acad.gb.newScore')} htmlFor="am-score" required><Input id="am-score" name="score" type="number" min={0} max={100} step="0.5" defaultValue={score} dir="ltr" required /></Field>
          <Field label={t('common.reason')} htmlFor="am-reason" required><Textarea id="am-reason" name="reason" required minLength={3} placeholder={t('common.reasonPlaceholder')} /></Field>
          <div className="flex justify-end"><Button type="submit" disabled={pending}>{t('common.save')}</Button></div>
        </form>
      </Modal>
    </Dialog>
  );
}

/* ───────────── final projects ───────────── */

export function EvaluateForm({ submissionId, criteria }: { submissionId: string; criteria: { id: string; label: string; max: number; weight: number }[] }) {
  const t = useTranslations('acad.fp');
  const router = useRouter();
  const { run, pending } = useAction(evaluateFinalProjectAction, { successMessage: t('evaluated') });
  return (
    <form className="flex flex-col gap-3" onSubmit={async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      if ((await run({ submissionId, scores: Object.fromEntries(criteria.map((c) => [c.id, Number(fd.get(c.id))])), comments: String(fd.get('comments') ?? '') || undefined })).ok) router.refresh();
    }}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {criteria.map((c) => (
          <Field key={c.id} label={`${c.label} (${c.weight}%)`} htmlFor={`ev-${submissionId}-${c.id}`}><Input id={`ev-${submissionId}-${c.id}`} name={c.id} type="number" min={0} max={c.max} step="0.5" required dir="ltr" placeholder={`/ ${c.max}`} /></Field>
        ))}
      </div>
      <Field label={t('comments')} htmlFor={`ev-${submissionId}-c`}><Textarea id={`ev-${submissionId}-c`} name="comments" className="min-h-14" /></Field>
      <div className="flex justify-end"><Button type="submit" disabled={pending}>{t('evaluate')}</Button></div>
    </form>
  );
}

export function FinalProjectForm({ groupId, maxMb, resubmit }: { groupId: string; maxMb: number; resubmit: boolean }) {
  const t = useTranslations('acad.fp');
  const router = useRouter();
  const [file, setFile] = React.useState<FileRef | null>(null);
  const { key, renew } = useIdempotencyKey();
  const { run, pending } = useAction(submitFinalProjectAction, { successMessage: t('submittedOk') });
  return (
    <form className="flex flex-col gap-4" onSubmit={async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      if ((await run({ groupId, link: String(fd.get('link') ?? '') || undefined, notes: String(fd.get('notes') ?? '') || undefined, files: file ? [file] : [], idempotencyKey: key })).ok) {
        renew();
        router.refresh();
      }
    }}>
      <Field label={t('link')} htmlFor="fp-link"><Input id="fp-link" name="link" type="url" dir="ltr" /></Field>
      <UploadField id="fp-file" purpose="submissions" value={file} onChange={setFile} maxMb={maxMb} />
      <Field label={t('notes')} htmlFor="fp-notes"><Textarea id="fp-notes" name="notes" className="min-h-16" maxLength={3000} /></Field>
      <div className="flex justify-end"><Button type="submit" disabled={pending}><Send />{resubmit ? t('resubmit') : t('submit')}</Button></div>
    </form>
  );
}

/* ───────────── messaging ───────────── */

export function MessageComposer({ threadId, disabled }: { threadId: string; disabled?: boolean }) {
  const t = useTranslations('acad.msg');
  const router = useRouter();
  const [body, setBody] = React.useState('');
  const { run, pending } = useAction(sendMessageAction);
  if (disabled) return <p className="text-caption text-muted">{t('noReply')}</p>;
  return (
    <form className="flex gap-2 items-end" onSubmit={async (e) => {
      e.preventDefault();
      if (!body.trim()) return;
      if ((await run({ threadId, body })).ok) {
        setBody('');
        router.refresh();
      }
    }}>
      <Textarea aria-label={t('placeholder')} placeholder={t('placeholder')} value={body} onChange={(e) => setBody(e.target.value)} className="min-h-11 flex-1" maxLength={4000} />
      <Button type="submit" disabled={pending || !body.trim()} aria-label={t('send')}><Send /><span className="max-sm:sr-only">{t('send')}</span></Button>
    </form>
  );
}

export function OpenThreadButton({ kind, targetId, base, label }: { kind: 'direct' | 'group'; targetId: string; base: string; label: string }) {
  const router = useRouter();
  const d = useAction(openDirectThreadAction);
  const g = useAction(openGroupThreadAction);
  return <Button size="sm" variant="secondary" disabled={d.pending || g.pending} onClick={async () => {
    const r = kind === 'direct' ? await d.run({ instructorId: targetId }) : await g.run({ groupId: targetId });
    if (r.ok) router.push(`${base}/${r.data.threadId}`);
  }}>{label}</Button>;
}
