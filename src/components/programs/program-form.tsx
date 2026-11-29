'use client';
import * as React from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/input';
import { useAction } from '@/components/forms/use-action';
import { saveLevelAction, saveProgramAction } from '@/app/[locale]/app/programs-actions';

type P = { id?: string; code?: string; slug?: string; nameAr?: string; nameEn?: string; descriptionAr?: string | null; descriptionEn?: string | null; category?: string | null; isActive?: boolean };

export function ProgramForm({ program, base }: { program: P; base: string }) {
  const t = useTranslations();
  const router = useRouter();
  const { run, pending } = useAction(saveProgramAction, { successMessage: t('programs.saved') });
  return (
    <form
      className="grid grid-cols-1 gap-4 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const s = (k: string) => String(fd.get(k) ?? '').trim();
        const r = await run({ id: program.id, code: s('code'), slug: s('slug'), nameAr: s('nameAr'), nameEn: s('nameEn'), descriptionAr: s('descAr') || undefined, descriptionEn: s('descEn') || undefined, category: s('category') || undefined, isActive: fd.get('isActive') === 'on' });
        if (!r.ok) return;
        if (program.id) router.refresh();
        else router.push(`${base}/${r.data.id}`);
      }}
    >
      <Field label={t('programs.code')} htmlFor="p-code" required><Input id="p-code" name="code" defaultValue={program.code} dir="ltr" maxLength={6} required /></Field>
      <Field label={t('programs.slug')} htmlFor="p-slug" required><Input id="p-slug" name="slug" defaultValue={program.slug} dir="ltr" required /></Field>
      <Field label={t('common.nameAr')} htmlFor="p-ar" required><Input id="p-ar" name="nameAr" defaultValue={program.nameAr} required /></Field>
      <Field label={t('common.nameEn')} htmlFor="p-en" required><Input id="p-en" name="nameEn" defaultValue={program.nameEn} dir="ltr" required /></Field>
      <Field label={t('programs.descriptionAr')} htmlFor="p-dar"><Textarea id="p-dar" name="descAr" defaultValue={program.descriptionAr ?? ''} /></Field>
      <Field label={t('programs.descriptionEn')} htmlFor="p-den"><Textarea id="p-den" name="descEn" defaultValue={program.descriptionEn ?? ''} dir="ltr" /></Field>
      <Field label={t('programs.category')} htmlFor="p-cat"><Input id="p-cat" name="category" defaultValue={program.category ?? ''} /></Field>
      <label className="flex items-center gap-2 h-10 self-end"><input type="checkbox" name="isActive" defaultChecked={program.isActive ?? true} className="size-4 accent-[var(--primary-600)]" />{t('common.active')}</label>
      <div className="sm:col-span-2 flex justify-end"><Button type="submit" disabled={pending}>{t('common.save')}</Button></div>
    </form>
  );
}

export function AddLevelButton({ programId }: { programId: string }) {
  const t = useTranslations();
  const router = useRouter();
  const { run, pending } = useAction(saveLevelAction, { successMessage: t('programs.saved') });
  return (
    <Button variant="secondary" size="sm" disabled={pending} onClick={async () => (await run({ programId })).ok && router.refresh()}>
      <Plus />{t('programs.addLevel')}
    </Button>
  );
}
