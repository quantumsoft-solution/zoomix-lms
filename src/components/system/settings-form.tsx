'use client';
import * as React from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/input';
import { useAction } from '@/components/forms/use-action';
import { saveSettingsAction } from '@/app/[locale]/app/system-actions';

type Item = { key: string; value: unknown; version: number };

const COLOR_KEYS = new Set(['branding.primary600']); // gitleaks:allow (setting key name, not a secret)
const inputType = (it: Item) => (typeof it.value === 'number' ? 'number' : COLOR_KEYS.has(it.key) ? 'color' : 'text');

export function SettingsForm({ section, items }: { section: string; items: Item[] }) {
  const t = useTranslations('settings');
  const tc = useTranslations('common');
  const router = useRouter();
  const { run, pending } = useAction(saveSettingsAction, { successMessage: t('saved') });
  return (
    <form
      className="grid grid-cols-1 gap-4 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const values = items.map((it) => {
          let v: unknown = fd.get(it.key);
          if (typeof it.value === 'boolean') v = fd.get(it.key) === 'on';
          else if (Array.isArray(it.value)) v = String(fd.get(it.key) ?? '').split(/\n|,/).map((x) => x.trim()).filter(Boolean);
          else if (typeof it.value === 'number') v = Number(v);
          return { key: it.key, value: v, version: it.version };
        });
        if ((await run({ section, values })).ok) router.refresh();
      }}
    >
      {items.map((it) => {
        const label = t.has(`keys.${it.key}`) ? t(`keys.${it.key}`) : it.key;
        if (typeof it.value === 'boolean')
          return (
            <label key={it.key} className="flex items-center gap-2 sm:col-span-2">
              <input type="checkbox" name={it.key} defaultChecked={it.value} className="size-4 accent-[var(--primary-600)]" />{label}
            </label>
          );
        if (Array.isArray(it.value))
          return (
            <Field key={it.key} label={label} htmlFor={it.key} help={t('listHint')} className="sm:col-span-2">
              <Textarea id={it.key} name={it.key} defaultValue={(it.value as string[]).join('\n')} dir="ltr" />
            </Field>
          );
        return (
          <Field key={it.key} label={label} htmlFor={it.key}>
            <Input id={it.key} name={it.key} defaultValue={String(it.value ?? '')} type={inputType(it)} step="any" dir={typeof it.value === 'number' ? 'ltr' : undefined} />
          </Field>
        );
      })}
      <div className="sm:col-span-2 flex justify-end"><Button type="submit" disabled={pending}>{tc('save')}</Button></div>
    </form>
  );
}
