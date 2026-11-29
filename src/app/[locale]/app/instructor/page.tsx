import { setRequestLocale } from 'next-intl/server';
import { guardArea } from '@/server/area';
import { RoleHome } from '@/components/pages/role-home';

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { user, tenant } = await guardArea(locale, 'instructor');
  return <RoleHome user={user} tenant={tenant} locale={locale} phase={2} />;
}
