import { getTranslations } from 'next-intl/server';
import { CheckCircle2, XCircle } from 'lucide-react';
import type { UserCtx } from '@/server/ctx';
import { verifyCertificate } from '@/server/services/certificates';
import { Card } from '@/components/ui/card';
import { formatDate } from '@/lib/format';

/** Public certificate verification result (kept out of pages.tsx so the public route ships no app-only client JS). */
export async function VerifyResult({ db, code, locale }: { db: UserCtx['db']; code: string; locale: string }) {
  const t = await getTranslations('comp.verify');
  const v = await verifyCertificate(db, code.trim().toUpperCase());
  const ar = locale === 'ar';
  if (!v) return <Card className="flex items-center gap-3 border-danger/40"><XCircle className="size-6 text-danger" /><b>{t('notFound')}</b></Card>;
  return (
    <Card className={`flex flex-col gap-3 ${v.valid ? 'border-success/40' : 'border-danger/40'}`}>
      <div className="flex items-center gap-2">{v.valid ? <CheckCircle2 className="size-6 text-success" /> : <XCircle className="size-6 text-danger" />}<b className={v.valid ? 'text-success' : 'text-danger'}>{v.valid ? t('valid') : t('revoked')}</b></div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-small">
        <dt className="text-muted">{t('name')}</dt><dd className="font-semibold">{ar ? v.name.ar : v.name.en}</dd>
        <dt className="text-muted">{t('program')}</dt><dd>{ar ? v.program.ar : v.program.en}</dd>
        <dt className="text-muted">{t('level')}</dt><dd>{ar ? v.level.ar : v.level.en}</dd>
        <dt className="text-muted">{t('issued')}</dt><dd>{v.issuedAt ? formatDate(v.issuedAt, locale) : '—'}</dd>
        <dt className="text-muted">{t('number')}</dt><dd className="num"><bdi dir="ltr">{v.number}</bdi></dd>
      </dl>
    </Card>
  );
}
