'use client';
import * as React from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/input';
import { useAction } from '@/components/forms/use-action';
import { cancelSessionAction, createMakeupAction, setLinksAction } from '@/app/[locale]/app/ops-actions';

export function SessionTools({ sessionId, status, meetingUrl, recordingUrl, defaultStart, durationMin }: { sessionId: string; status: string; meetingUrl: string | null; recordingUrl: string | null; defaultStart: string; durationMin: number }) {
  const t = useTranslations();
  const router = useRouter();
  const links = useAction(setLinksAction, { successMessage: t('sch.linksSaved') });
  const cancel = useAction(cancelSessionAction, { successMessage: t('sch.cancelled') });
  const makeup = useAction(createMakeupAction, { successMessage: t('sch.makeupCreated') });
  const [reason, setReason] = React.useState('');
  const [mStart, setMStart] = React.useState(() => new Date(new Date(defaultStart).getTime() + 7 * 86400_000).toISOString().slice(0, 16));
  return (
    <div className="flex flex-col gap-5">
      <form
        className="flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          if ((await links.run({ sessionId, meetingUrl: String(fd.get('m') ?? '') || null, recordingUrl: String(fd.get('r') ?? '') || null })).ok) router.refresh();
        }}
      >
        <h3 className="text-h3 font-semibold">{t('sch.links')}</h3>
        <Field label={t('sch.meetingUrl')} htmlFor="s-m"><Input id="s-m" name="m" type="url" dir="ltr" defaultValue={meetingUrl ?? ''} /></Field>
        <Field label={t('sch.recordingUrl')} htmlFor="s-r"><Input id="s-r" name="r" type="url" dir="ltr" defaultValue={recordingUrl ?? ''} /></Field>
        <div><Button size="sm" variant="secondary" disabled={links.pending}>{t('common.save')}</Button></div>
      </form>
      {status === 'SCHEDULED' || status === 'MAKEUP' ? (
        <div className="flex flex-col gap-2 border-t border-border pt-4">
          <h3 className="text-h3 font-semibold">{t('sch.cancel')}</h3>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('common.reasonPlaceholder')} aria-label={t('common.reason')} className="min-h-14" />
          <div><Button size="sm" variant="danger" disabled={cancel.pending || reason.trim().length < 3} onClick={async () => (await cancel.run({ sessionId, reason })).ok && router.refresh()}>{t('sch.cancel')}</Button></div>
        </div>
      ) : null}
      {status === 'CANCELLED' ? (
        <div className="flex flex-col gap-2 border-t border-border pt-4">
          <h3 className="text-h3 font-semibold">{t('sch.makeup')}</h3>
          <Field label={t('sch.start')} htmlFor="s-ms"><Input id="s-ms" type="datetime-local" value={mStart} onChange={(e) => setMStart(e.target.value)} /></Field>
          <div>
            <Button
              size="sm"
              disabled={makeup.pending}
              onClick={async () => {
                const start = new Date(mStart);
                if ((await makeup.run({ sessionId, startAt: start, endAt: new Date(start.getTime() + durationMin * 60000) })).ok) router.refresh();
              }}
            >
              {t('sch.makeup')}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
