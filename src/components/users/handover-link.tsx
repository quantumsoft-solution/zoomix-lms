'use client';
import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Copy, KeyRound, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAction } from '@/components/forms/use-action';
import { handoverLinkAction } from '@/app/[locale]/app/users-actions';

/** Activation link for an account that never signed in (D64): copy or send via WhatsApp. Single use, 72 h. */
export function HandoverLink({ userId, phone }: { userId: string; phone?: string | null }) {
  const t = useTranslations('users.handover');
  const locale = useLocale() as 'ar' | 'en';
  const { run, pending } = useAction(handoverLinkAction);
  const [link, setLink] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  if (!link)
    return (
      <div className="flex flex-col gap-2" data-testid="handover">
        <p className="text-small text-muted">{t('help')}</p>
        <div>
          <Button variant="secondary" disabled={pending} onClick={async () => { const r = await run({ id: userId, locale }); if (r.ok) setLink(r.data.link); }}>
            <KeyRound />{t('create')}
          </Button>
        </div>
      </div>
    );
  const wa = `https://wa.me/${phone ? `2${phone.replace(/^\+?2?/, '')}` : ''}?text=${encodeURIComponent(`${t('message')}\n${link}`)}`;
  return (
    <div className="flex flex-col gap-2" data-testid="handover">
      <Input readOnly value={link} dir="ltr" onFocus={(e) => e.currentTarget.select()} aria-label={t('create')} />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={async () => { await navigator.clipboard.writeText(link).catch(() => {}); setCopied(true); }}><Copy />{copied ? t('copied') : t('copy')}</Button>
        <Button size="sm" asChild><a href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle />{t('whatsapp')}</a></Button>
      </div>
      <p className="text-caption text-muted">{t('once')}</p>
    </div>
  );
}
