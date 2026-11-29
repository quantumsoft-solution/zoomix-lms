import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { CertificatePrintPage } from '@/components/completion/pages';

export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'reception', 'certificates', 'view');
  return <CertificatePrintPage ctx={ctx} locale={locale} id={id} />;
}
