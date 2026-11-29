import { notFound } from 'next/navigation';
import { guardArea, resolveComingSoon } from '@/server/area';
import { ComingSoon } from '@/components/pages/coming-soon';

export default async function Pending({ params }: { params: Promise<{ locale: string; rest: string[] }> }) {
  const { locale, rest } = await params;
  const { user } = await guardArea(locale, 'instructor');
  if (rest.length !== 1) notFound();
  const { key, phase } = resolveComingSoon(user.role, rest[0]);
  return <ComingSoon titleKey={key} phase={phase} />;
}
