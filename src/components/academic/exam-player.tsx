'use client';
import * as React from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Clock, Check, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea, Input } from '@/components/ui/input';
import { useAction } from '@/components/forms/use-action';
import { saveAnswerAction, submitAttemptAction } from '@/app/[locale]/app/academic-actions';

type Q = { id: string; type: 'MCQ_SINGLE' | 'MCQ_MULTI' | 'TRUE_FALSE' | 'SHORT' | 'ESSAY'; text: string; options: { id: string; text: string }[]; points: number };
type Val = string | boolean | string[] | null;

/**
 * Exam player (J-S4): the server owns the timer (expiresAt); each answer autosaves on change (debounced for text).
 * When the clock hits zero the attempt is submitted; the server also finalizes expired attempts on any access.
 */
export function ExamPlayer({ attemptId, title, expiresAt, questions, initial }: { attemptId: string; title: string; expiresAt: string; questions: Q[]; initial: Record<string, Val> }) {
  const t = useTranslations('acad.exam');
  const router = useRouter();
  const [answers, setAnswers] = React.useState<Record<string, Val>>(initial);
  const [saving, setSaving] = React.useState(0);
  const [left, setLeft] = React.useState(() => Math.max(0, new Date(expiresAt).getTime() - Date.now()));
  const [done, setDone] = React.useState(false);
  const save = useAction(saveAnswerAction);
  const submit = useAction(submitAttemptAction);
  const timers = React.useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const pendingVals = React.useRef<Record<string, Val>>({});
  const finishing = React.useRef(false);

  const finish = React.useCallback(async () => {
    if (finishing.current) return;
    finishing.current = true;
    setDone(true);
    // flush debounced answers first so the last keystrokes are never lost
    const left = Object.entries(pendingVals.current);
    pendingVals.current = {};
    for (const [qid, value] of left) {
      clearTimeout(timers.current[qid]);
      await save.run({ attemptId, questionId: qid, value });
    }
    await submit.run({ attemptId });
    router.refresh();
  }, [attemptId, router, save, submit]);

  React.useEffect(() => {
    const h = setInterval(() => {
      const ms = Math.max(0, new Date(expiresAt).getTime() - Date.now());
      setLeft(ms);
      if (ms === 0) void finish();
    }, 1000);
    return () => clearInterval(h);
  }, [expiresAt, finish]);

  const put = (qid: string, value: Val, debounce = 0) => {
    setAnswers((a) => ({ ...a, [qid]: value }));
    clearTimeout(timers.current[qid]);
    pendingVals.current[qid] = value;
    timers.current[qid] = setTimeout(async () => {
      delete pendingVals.current[qid];
      setSaving((n) => n + 1);
      const r = await save.run({ attemptId, questionId: qid, value });
      setSaving((n) => n - 1);
      if (!r.ok && r.error === 'attemptExpired') router.refresh();
    }, debounce);
  };

  const mm = String(Math.floor(left / 60000)).padStart(2, '0');
  const ss = String(Math.floor((left % 60000) / 1000)).padStart(2, '0');
  const answered = questions.filter((q) => answers[q.id] !== undefined && answers[q.id] !== '' && !(Array.isArray(answers[q.id]) && (answers[q.id] as string[]).length === 0)).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="sticky top-0 z-10 -mx-4 px-4 py-3 bg-surface/95 backdrop-blur border-b border-border flex flex-wrap items-center gap-3">
        <h1 className="text-h2 font-semibold flex-1 min-w-0 truncate">{title}</h1>
        <span className="text-caption text-muted num">{answered}/{questions.length}</span>
        <span className="text-caption text-muted inline-flex items-center gap-1">{saving > 0 ? <><Loader2 className="size-3.5 animate-spin" />{t('saving')}</> : <><Check className="size-3.5" />{t('saved')}</>}</span>
        <span role="timer" aria-label={t('timeLeft')} className={`inline-flex items-center gap-1.5 font-bold num px-3 h-9 rounded-md ${left < 120000 ? 'bg-danger-bg text-danger' : 'bg-surface-2'}`} dir="ltr"><Clock className="size-4" />{mm}:{ss}</span>
      </div>
      <ol className="flex flex-col gap-4">
        {questions.map((q, i) => (
          <li key={q.id}>
            <Card>
              <div className="flex items-start gap-3 mb-3">
                <span className="size-7 rounded-full bg-primary-50 text-primary-600 grid place-items-center text-small font-bold num shrink-0">{i + 1}</span>
                <p className="flex-1 font-medium whitespace-pre-wrap">{q.text}</p>
                <span className="text-caption text-muted num shrink-0">{q.points}</span>
              </div>
              {q.type === 'MCQ_SINGLE' || q.type === 'MCQ_MULTI' ? (
                <div className="flex flex-col gap-2" role={q.type === 'MCQ_SINGLE' ? 'radiogroup' : 'group'}>
                  {q.options.map((o) => {
                    const cur = answers[q.id];
                    const checked = q.type === 'MCQ_SINGLE' ? cur === o.id : Array.isArray(cur) && cur.includes(o.id);
                    return (
                      <label key={o.id} className={`flex items-center gap-3 min-h-11 px-3 rounded-md border cursor-pointer ${checked ? 'border-primary-600 bg-primary-50' : 'border-border'}`}>
                        <input
                          type={q.type === 'MCQ_SINGLE' ? 'radio' : 'checkbox'}
                          name={q.id}
                          checked={checked}
                          disabled={done}
                          onChange={(e) => {
                            if (q.type === 'MCQ_SINGLE') put(q.id, o.id);
                            else {
                              const arr = Array.isArray(cur) ? cur : [];
                              put(q.id, e.target.checked ? [...arr, o.id] : arr.filter((x) => x !== o.id));
                            }
                          }}
                          className="size-4"
                        />
                        <span>{o.text}</span>
                      </label>
                    );
                  })}
                </div>
              ) : q.type === 'TRUE_FALSE' ? (
                <div className="flex gap-2" role="radiogroup">
                  {[true, false].map((v) => (
                    <label key={String(v)} className={`flex-1 flex items-center justify-center gap-2 h-11 rounded-md border cursor-pointer ${answers[q.id] === v ? 'border-primary-600 bg-primary-50' : 'border-border'}`}>
                      <input type="radio" name={q.id} checked={answers[q.id] === v} disabled={done} onChange={() => put(q.id, v)} className="size-4" />
                      {v ? t('true') : t('false')}
                    </label>
                  ))}
                </div>
              ) : q.type === 'SHORT' ? (
                <Input aria-label={t('answer')} value={(answers[q.id] as string) ?? ''} disabled={done} onChange={(e) => put(q.id, e.target.value, 800)} maxLength={500} />
              ) : (
                <Textarea aria-label={t('answer')} value={(answers[q.id] as string) ?? ''} disabled={done} onChange={(e) => put(q.id, e.target.value, 1200)} className="min-h-32" maxLength={20000} />
              )}
            </Card>
          </li>
        ))}
      </ol>
      <div className="flex justify-end gap-3">
        <Button size="lg" disabled={done || submit.pending} onClick={() => window.confirm(t('confirmSubmit')) && void finish()}>{t('submit')}</Button>
      </div>
    </div>
  );
}
