'use client';
import * as React from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Field, Select, Textarea } from '@/components/ui/input';
import { useAction } from '@/components/forms/use-action';
import { assignInstructorAction, transitionGroupAction } from '@/app/[locale]/app/groups-actions';

export function AssignInstructorForm({ groupId, current, instructors }: { groupId: string; current: string | null; instructors: { id: string; label: string }[] }) {
  const t = useTranslations();
  const router = useRouter();
  const { run, pending } = useAction(assignInstructorAction, { successMessage: t('groups.detail.assigned') });
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        if ((await run({ groupId, instructorId: String(fd.get('instructorId')), reason: String(fd.get('reason')) })).ok) router.refresh();
      }}
    >
      <Field label={t('groups.wizard.instructor')} htmlFor="ai-inst">
        <Select id="ai-inst" name="instructorId" defaultValue={current ?? ''} required>
          <option value="" disabled>{t('groups.noInstructor')}</option>
          {instructors.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
        </Select>
      </Field>
      <Field label={t('common.reason')} htmlFor="ai-reason" required>
        <Textarea id="ai-reason" name="reason" required minLength={3} className="min-h-16" placeholder={t('common.reasonPlaceholder')} />
      </Field>
      <p className="text-caption text-muted">{t('groups.detail.assignNote')}</p>
      <div className="flex justify-end"><Button type="submit" disabled={pending}>{t('common.save')}</Button></div>
    </form>
  );
}

const NEXT: Record<string, ('OPEN' | 'RUNNING' | 'COMPLETED' | 'CANCELLED')[]> = {
  PLANNED: ['OPEN', 'CANCELLED'],
  OPEN: ['RUNNING', 'CANCELLED'],
  RUNNING: ['COMPLETED', 'CANCELLED'],
};

export function GroupStatusControls({ groupId, status }: { groupId: string; status: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [reason, setReason] = React.useState('');
  const { run, pending } = useAction(transitionGroupAction, { successMessage: t('groups.detail.statusChanged') });
  const next = NEXT[status] ?? [];
  if (!next.length) return null;
  return (
    <div className="flex flex-col gap-3">
      {next.includes('CANCELLED') ? (
        <Field label={t('common.reason')} htmlFor="gs-reason"><Textarea id="gs-reason" value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-14" placeholder={t('common.reasonPlaceholder')} /></Field>
      ) : null}
      <div className="flex flex-wrap gap-2.5">
        {next.map((to) => (
          <Button
            key={to}
            variant={to === 'CANCELLED' ? 'danger' : 'secondary'}
            size="sm"
            disabled={pending || (to === 'CANCELLED' && reason.trim().length < 3)}
            onClick={async () => (await run({ groupId, to, reason: reason || undefined })).ok && router.refresh()}
          >
            {t('groups.detail.moveTo', { status: t(`status.${to}`) })}
          </Button>
        ))}
      </div>
    </div>
  );
}
