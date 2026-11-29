import type { ReactNode } from 'react';
import { guardArea } from '@/server/area';

export default async function AreaLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await guardArea(locale, 'instructor');
  return children;
}
