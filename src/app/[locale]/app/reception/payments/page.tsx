import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { getBranchFilter } from '@/server/branch-filter';
import { PaymentsPage } from '@/components/finance/payments-page';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx, user } = await guardPage(locale, 'reception', 'payments', 'view');
  return <PaymentsPage ctx={ctx} locale={locale} base={`/${locale}/app/reception`} branchId={await getBranchFilter(user, 'payments')} />;
}
