import { redirect } from 'next/navigation';
import { requireUser } from '@/server/auth/session';
import { ROLE_BASE } from '@/lib/nav';

export default async function AppIndex({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const user = await requireUser(locale);
  redirect(`/${locale}/app/${ROLE_BASE[user.role]}`);
}
