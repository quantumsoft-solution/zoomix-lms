'use client';
import * as React from 'react';
import { useTranslations } from 'next-intl';
import { CheckCheck, CloudOff, RefreshCw, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Avatar } from '@/components/ui/avatar';
import { Chip, ModeChip } from '@/components/ui/chip';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { AttendanceSegment, type AttStatus } from './attendance-marker';
import { saveAttendanceAction } from '@/app/[locale]/app/ops-actions';

export interface RosterRow {
  enrollmentId: string;
  name: string;
  mode: 'IN_PERSON' | 'ONLINE';
  status: AttStatus | null;
  absences: number;
  limit: number;
  exceeded: boolean;
}

type Pending = { sessionId: string; marks: { enrollmentId: string; status: AttStatus }[]; reason?: string; idempotencyKey: string };
const QUEUE_KEY = 'att-queue-v1';

function readQueue(): Pending[] {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]');
  } catch {
    return [];
  }
}
function writeQueue(q: Pending[]) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(q));
  } catch {
    /* storage unavailable — keep in memory only */
  }
}

/**
 * One-screen attendance (J-I2): "mark all present", 44px segments, sticky save. Offline-tolerant (docs/14 §3):
 * failed saves go to a local queue with their idempotency key and retry automatically; the server dedupes.
 */
export function AttendanceScreen({ sessionId, rows, requireReason }: { sessionId: string; rows: RosterRow[]; requireReason: boolean }) {
  const t = useTranslations();
  const toast = useToast();
  const [marks, setMarks] = React.useState<Record<string, AttStatus>>(() => Object.fromEntries(rows.map((r) => [r.enrollmentId, r.status ?? 'PRESENT'])));
  const [reason, setReason] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [queued, setQueued] = React.useState(0);
  const [synced, setSynced] = React.useState(rows.some((r) => r.status));
  const labels = { PRESENT: t('status.PRESENT'), ABSENT: t('status.ABSENT'), LATE: t('status.LATE'), EXCUSED: t('status.EXCUSED') };

  const flush = React.useCallback(async () => {
    const q = readQueue();
    if (!q.length) return setQueued(0);
    const left: Pending[] = [];
    for (const item of q) {
      try {
        const r = await saveAttendanceAction(item);
        if (!r.ok && ['network', 'server'].includes(r.error)) left.push(item);
      } catch {
        left.push(item);
      }
    }
    writeQueue(left);
    setQueued(left.length);
    if (!left.length) {
      setSynced(true);
      toast('success', t('att.synced'));
    }
  }, [t, toast]);

  React.useEffect(() => {
    setQueued(readQueue().length);
    void flush();
    const on = () => void flush();
    window.addEventListener('online', on);
    const h = setInterval(on, 15_000);
    return () => {
      window.removeEventListener('online', on);
      clearInterval(h);
    };
  }, [flush]);

  const save = async () => {
    const payload: Pending = { sessionId, marks: rows.map((r) => ({ enrollmentId: r.enrollmentId, status: marks[r.enrollmentId] })), reason: reason || undefined, idempotencyKey: crypto.randomUUID().replace(/-/g, '') };
    setSaving(true); // optimistic: the UI already shows the marks
    try {
      if (!navigator.onLine) throw new Error('offline');
      const r = await saveAttendanceAction(payload);
      if (r.ok) {
        setSynced(true);
        toast('success', t('att.saved'));
      } else if (['network', 'server'].includes(r.error)) throw new Error(r.error);
      else toast('danger', t.has(`errors.${r.error}`) ? t(`errors.${r.error}` as never) : t('errors.server', { ref: '' }));
    } catch {
      writeQueue([...readQueue(), payload]);
      setQueued(readQueue().length);
      setSynced(false);
      toast('info', t('att.queued'));
    } finally {
      setSaving(false);
    }
  };

  const counts = Object.values(marks).reduce((a, s) => ({ ...a, [s]: (a[s] ?? 0) + 1 }), {} as Record<string, number>);
  if (!rows.length) return <p className="text-muted">{t('att.noStudents')}</p>;
  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
        <div className="flex items-center gap-2">
          {queued > 0 ? <Chip tone="warning"><CloudOff className="size-3.5" />{t('att.syncPending', { count: queued })}</Chip> : synced ? <Chip tone="success"><Check className="size-3.5" />{t('att.synced')}</Chip> : null}
          {queued > 0 ? <Button size="sm" variant="ghost" onClick={() => void flush()} aria-label={t('errors.retry')}><RefreshCw /></Button> : null}
        </div>
        <Button size="sm" variant="secondary" onClick={() => setMarks(Object.fromEntries(rows.map((r) => [r.enrollmentId, 'PRESENT'])))}><CheckCheck />{t('att.allPresent')}</Button>
      </div>
      <ul>
        {rows.map((r) => (
          <li key={r.enrollmentId} className="flex flex-wrap items-center gap-3 py-2.5 border-b border-border">
            <div className="flex items-center gap-2.5 flex-1 min-w-44">
              <Avatar name={r.name} />
              <div className="min-w-0">
                <b className="block font-semibold truncate">{r.name}</b>
                <span className="flex flex-wrap items-center gap-1.5">
                  {r.mode === 'ONLINE' ? <ModeChip mode="ONLINE" label={t('att.online')} /> : null}
                  <span className={`text-caption ${r.exceeded ? 'text-danger' : r.absences >= r.limit * 0.75 && r.absences > 0 ? 'text-warning' : 'text-muted'}`}>{r.exceeded ? t('att.overLimit') : t('att.absences', { count: r.absences, limit: r.limit })}</span>
                </span>
              </div>
            </div>
            <AttendanceSegment name={r.name} value={marks[r.enrollmentId]} labels={labels} onChange={(s) => setMarks((m) => ({ ...m, [r.enrollmentId]: s }))} />
          </li>
        ))}
      </ul>
      {requireReason ? <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('att.reasonManual')} aria-label={t('att.reasonManual')} className="mt-3" /> : null}
      <div className="sticky bottom-16 md:bottom-0 bg-surface/95 backdrop-blur border-t border-border -mx-5 px-5 py-3 mt-3 flex flex-wrap items-center justify-between gap-3">
        <span className="text-caption text-muted">{t('att.summary', { present: counts.PRESENT ?? 0, absent: counts.ABSENT ?? 0, late: counts.LATE ?? 0, excused: counts.EXCUSED ?? 0 })}</span>
        <Button onClick={save} disabled={saving || (requireReason && reason.trim().length < 3)} size="lg">{t('att.save')}</Button>
      </div>
    </div>
  );
}
