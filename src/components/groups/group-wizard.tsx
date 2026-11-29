'use client';
import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { AlertTriangle, CheckCircle2, Eye, OctagonX, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/input';
import { Chip, ModeChip } from '@/components/ui/chip';
import { useAction, useIdempotencyKey } from '@/components/forms/use-action';
import { createGroupAction, previewGroupAction } from '@/app/[locale]/app/groups-actions';
import { formatDate, formatTime } from '@/lib/format';

type Opt = { id: string; label: string };
interface Options {
  levels: (Opt & { capacity: number; sessions: number })[];
  branches: (Opt & { isOnline: boolean })[];
  rooms: (Opt & { branchId: string; capacity: number })[];
  instructors: (Opt & { branchIds: string[] })[];
}
type Slot = { weekday: number; startTime: string; endTime: string };
type Preview = {
  sessions: { index: number; date: string; startAt: string; endAt: string; titleAr: string | null; titleEn: string | null }[];
  conflicts: { type: string; severity: 'BLOCK' | 'WARN'; index: number; params: Record<string, string | number> }[];
  endDate: string;
};

export function GroupWizard({ options, base, tz }: { options: Options; base: string; tz: string }) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const idem = useIdempotencyKey();
  const pv = useAction(previewGroupAction);
  const cr = useAction(createGroupAction);
  const [levelId, setLevelId] = React.useState(options.levels[0]?.id ?? '');
  const [branchId, setBranchId] = React.useState(options.branches.find((b) => !b.isOnline)?.id ?? options.branches[0]?.id ?? '');
  const [mode, setMode] = React.useState<'IN_PERSON' | 'ONLINE' | 'HYBRID'>('IN_PERSON');
  const [capacity, setCapacity] = React.useState(options.levels[0]?.capacity ?? 16);
  const [instructorId, setInstructorId] = React.useState('');
  const [roomId, setRoomId] = React.useState('');
  const [meetingUrl, setMeetingUrl] = React.useState('');
  const [startDate, setStartDate] = React.useState('');
  const [openNow, setOpenNow] = React.useState(true);
  const [pattern, setPattern] = React.useState<Slot[]>([{ weekday: 0, startTime: '18:00', endTime: '20:00' }, { weekday: 2, startTime: '18:00', endTime: '20:00' }]);
  const [preview, setPreview] = React.useState<Preview | null>(null);

  const rooms = options.rooms.filter((r) => r.branchId === branchId);
  const instructor = options.instructors.find((i) => i.id === instructorId);
  const branch = options.branches.find((b) => b.id === branchId);
  const notInBranch = instructor && branch && !branch.isOnline && mode !== 'ONLINE' && !instructor.branchIds.includes(branchId);
  const draft = () => ({
    levelId, branchId, deliveryMode: mode, capacity, instructorId, defaultRoomId: mode === 'ONLINE' ? '' : roomId,
    defaultMeetingUrl: mode === 'IN_PERSON' ? '' : meetingUrl, startDate, pattern, status: openNow ? ('OPEN' as const) : ('PLANNED' as const),
  });
  const invalidate = () => setPreview(null);
  const blocking = preview?.conflicts.filter((c) => c.severity === 'BLOCK').length ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label={t('groups.wizard.level')} htmlFor="g-level" className="sm:col-span-2 lg:col-span-3">
          <Select id="g-level" value={levelId} onChange={(e) => { setLevelId(e.target.value); setCapacity(options.levels.find((l) => l.id === e.target.value)?.capacity ?? capacity); invalidate(); }}>
            {options.levels.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </Select>
        </Field>
        <Field label={t('groups.wizard.branch')} htmlFor="g-branch">
          <Select id="g-branch" value={branchId} onChange={(e) => { setBranchId(e.target.value); setRoomId(''); if (options.branches.find((b) => b.id === e.target.value)?.isOnline) setMode('ONLINE'); invalidate(); }}>
            {options.branches.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
          </Select>
        </Field>
        <Field label={t('groups.wizard.mode')} htmlFor="g-mode">
          <Select id="g-mode" value={mode} onChange={(e) => { setMode(e.target.value as typeof mode); invalidate(); }} disabled={branch?.isOnline}>
            {(['IN_PERSON', 'ONLINE', 'HYBRID'] as const).map((m) => <option key={m} value={m}>{t(`mode.${m}`)}</option>)}
          </Select>
        </Field>
        <Field label={t('groups.wizard.capacity')} htmlFor="g-cap">
          <Input id="g-cap" type="number" min={1} max={500} value={capacity} onChange={(e) => { setCapacity(Number(e.target.value)); invalidate(); }} />
        </Field>
        <Field label={t('groups.wizard.instructor')} htmlFor="g-inst" error={notInBranch ? t('groups.wizard.notInBranch') : undefined}>
          <Select id="g-inst" value={instructorId} onChange={(e) => { setInstructorId(e.target.value); invalidate(); }}>
            <option value="">{t('groups.wizard.instructorLater')}</option>
            {options.instructors.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
          </Select>
        </Field>
        {mode !== 'ONLINE' ? (
          <Field label={t('groups.wizard.room')} htmlFor="g-room" required>
            <Select id="g-room" value={roomId} onChange={(e) => { setRoomId(e.target.value); invalidate(); }}>
              <option value="">{t('common.none')}</option>
              {rooms.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </Select>
          </Field>
        ) : null}
        {mode !== 'IN_PERSON' ? (
          <Field label={t('groups.wizard.meeting')} htmlFor="g-url">
            <Input id="g-url" type="url" dir="ltr" value={meetingUrl} onChange={(e) => setMeetingUrl(e.target.value)} placeholder="https://" />
          </Field>
        ) : null}
        <Field label={t('groups.wizard.startDate')} htmlFor="g-start" required>
          <Input id="g-start" type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); invalidate(); }} required />
        </Field>
      </div>

      <fieldset>
        <legend className="text-small font-medium mb-2">{t('groups.wizard.pattern')}</legend>
        <div className="flex flex-col gap-2">
          {pattern.map((p, i) => (
            <div key={i} className="grid gap-2 grid-cols-[1fr_auto] sm:grid-cols-[180px_130px_130px_40px] items-center">
              <Select aria-label={t('groups.wizard.pattern')} value={p.weekday} onChange={(e) => { setPattern((s) => s.map((x, j) => (j === i ? { ...x, weekday: Number(e.target.value) } : x))); invalidate(); }}>
                {[6, 0, 1, 2, 3, 4, 5].map((d) => <option key={d} value={d}>{t(`groups.weekdays.${d}`)}</option>)}
              </Select>
              <Input aria-label={t('groups.wizard.from')} type="time" value={p.startTime} onChange={(e) => { setPattern((s) => s.map((x, j) => (j === i ? { ...x, startTime: e.target.value } : x))); invalidate(); }} />
              <Input aria-label={t('groups.wizard.to')} type="time" value={p.endTime} onChange={(e) => { setPattern((s) => s.map((x, j) => (j === i ? { ...x, endTime: e.target.value } : x))); invalidate(); }} />
              <Button type="button" size="icon" variant="ghost" aria-label={t('programs.plans.remove')} disabled={pattern.length === 1} onClick={() => { setPattern((s) => s.filter((_, j) => j !== i)); invalidate(); }}><Trash2 /></Button>
            </div>
          ))}
        </div>
        <Button type="button" size="sm" variant="secondary" className="mt-2" disabled={pattern.length >= 7} onClick={() => setPattern((s) => [...s, { weekday: 4, startTime: '18:00', endTime: '20:00' }])}><Plus />{t('common.add')}</Button>
      </fieldset>

      <label className="flex items-center gap-2"><input type="checkbox" checked={openNow} onChange={(e) => setOpenNow(e.target.checked)} className="size-4 accent-[var(--primary-600)]" />{t('groups.wizard.openNow')}</label>

      <div className="flex flex-wrap gap-3">
        <Button
          variant="secondary"
          disabled={pv.pending || !startDate || !levelId || !branchId}
          onClick={async () => {
            const r = await pv.run(draft());
            if (r.ok) setPreview(r.data);
          }}
        >
          <Eye />{t('groups.wizard.preview')}
        </Button>
        <Button
          disabled={cr.pending || !preview || blocking > 0}
          onClick={async () => {
            const r = await cr.run({ ...draft(), idempotencyKey: idem.key });
            if (r.ok) router.push(`${base}/${r.data.id}`);
          }}
        >
          {t('groups.wizard.create')}
        </Button>
      </div>

      {preview ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-h3 font-semibold">{t('groups.wizard.previewTitle', { count: preview.sessions.length, end: formatDate(`${preview.endDate}T12:00:00Z`, locale) })}</h3>
            <ModeChip mode={mode} label={t(`mode.${mode}`)} />
            {preview.conflicts.length === 0 ? <Chip tone="success">{t('groups.wizard.noConflicts')}</Chip> : null}
          </div>
          <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {preview.sessions.map((s) => {
              const cs = preview.conflicts.filter((c) => c.index === s.index);
              const block = cs.some((c) => c.severity === 'BLOCK');
              return (
                <li key={s.index} className={`border rounded-[12px] p-3 ${block ? 'border-danger bg-danger-bg/40 [background-image:repeating-linear-gradient(45deg,transparent,transparent_6px,rgba(229,72,77,.06)_6px,rgba(229,72,77,.06)_12px)]' : cs.length ? 'border-warning' : 'border-border'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <b className="num">{s.index}</b>
                    <span className="text-small text-muted num">{formatDate(s.startAt, locale, { weekday: 'short', day: 'numeric', month: 'short' }, tz)} · <bdi dir="ltr">{formatTime(s.startAt, locale, tz)}–{formatTime(s.endAt, locale, tz)}</bdi></span>
                  </div>
                  <p className="text-small mt-1 truncate">{locale === 'ar' ? s.titleAr : s.titleEn}</p>
                  {cs.map((c, k) => (
                    <p key={k} className={`flex items-start gap-1.5 text-caption mt-1.5 ${c.severity === 'BLOCK' ? 'text-danger' : 'text-warning'}`}>
                      {c.severity === 'BLOCK' ? <OctagonX className="size-3.5 shrink-0 mt-0.5" /> : <AlertTriangle className="size-3.5 shrink-0 mt-0.5" />}
                      {t(`conflicts.${c.type}`, c.params)}
                    </p>
                  ))}
                  {!cs.length ? <CheckCircle2 aria-hidden className="size-4 text-success mt-1.5" /> : null}
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}
    </div>
  );
}
