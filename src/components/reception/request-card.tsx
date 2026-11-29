'use client';
import * as React from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Phone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { A } from '@/components/ui/a';
import { useAction } from '@/components/forms/use-action';
import { updateRequestAction } from '@/app/[locale]/app/ops-actions';

export function RequestActions({ id, status, phone, registerHref }: { id: string; status: string; phone: string; registerHref: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [note, setNote] = React.useState('');
  const { run, pending } = useAction(updateRequestAction, { successMessage: t('req.updated') });
  const go = async (s?: 'CONTACTED' | 'ACCEPTED' | 'REJECTED') => (await run({ id, status: s, note: note || undefined })).ok && (setNote(''), router.refresh());
  const open = !['ENROLLED', 'REJECTED', 'CANCELLED'].includes(status);
  return (
    <div className="flex flex-col gap-2 mt-2">
      <div className="flex flex-wrap gap-2">
        <Button asChild size="sm" variant="secondary"><a href={`tel:${phone}`}><Phone />{t('pay.call')}</a></Button>
        {open && status === 'NEW' ? <Button size="sm" variant="secondary" disabled={pending} onClick={() => go('CONTACTED')}>{t('req.contacted')}</Button> : null}
        {open ? <Button asChild size="sm"><A href={registerHref}>{t('req.convert')}</A></Button> : null}
        {open ? <Button size="sm" variant="ghost" disabled={pending} onClick={() => go('REJECTED')}>{t('req.reject')}</Button> : null}
      </div>
      {open ? (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (note.trim()) void go(); }}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('req.addNote')} aria-label={t('req.addNote')} className="h-9" />
          <Button size="sm" variant="secondary" disabled={pending || !note.trim()}>{t('common.add')}</Button>
        </form>
      ) : null}
    </div>
  );
}
