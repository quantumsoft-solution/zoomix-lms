'use client';
import * as React from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/input';
import { useAction } from '@/components/forms/use-action';
import { bookRoomAction } from '@/app/[locale]/app/ops-actions';

export function BookRoomForm({ rooms }: { rooms: { id: string; label: string }[] }) {
  const t = useTranslations();
  const router = useRouter();
  const { run, pending } = useAction(bookRoomAction, { successMessage: t('sch.booked') });
  return (
    <form
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6 items-end"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const r = await run({ roomId: String(fd.get('room')), startAt: new Date(String(fd.get('start'))), endAt: new Date(String(fd.get('end'))), purpose: String(fd.get('purpose')) as 'EVENT', title: String(fd.get('title')) });
        if (r.ok) router.refresh();
      }}
    >
      <Field label={t('sch.room')} htmlFor="b-room"><Select id="b-room" name="room">{rooms.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</Select></Field>
      <Field label={t('sch.start')} htmlFor="b-start"><Input id="b-start" name="start" type="datetime-local" required /></Field>
      <Field label={t('sch.end')} htmlFor="b-end"><Input id="b-end" name="end" type="datetime-local" required /></Field>
      <Field label={t('sch.bookingTitle')} htmlFor="b-title"><Input id="b-title" name="title" required minLength={2} /></Field>
      <Field label={t('common.status')} htmlFor="b-purpose"><Select id="b-purpose" name="purpose">{(['EVENT', 'OTHER'] as const).map((p) => <option key={p} value={p}>{t(`sch.purposes.${p}`)}</option>)}</Select></Field>
      <Button type="submit" disabled={pending}>{t('sch.bookRoom')}</Button>
    </form>
  );
}
