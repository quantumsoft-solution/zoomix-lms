import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { ReceiptPage } from '@/components/finance/receipt-page';

export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'reception', 'payments', 'view');
  return <ReceiptPage ctx={ctx} locale={locale} id={id} />;
}
