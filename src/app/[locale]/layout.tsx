import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import { NextIntlClientProvider, hasLocale } from 'next-intl';
import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import { IBM_Plex_Sans_Arabic, Inter } from 'next/font/google';
import { routing, dirOf } from '@/i18n/routing';
import { THEME_COOKIE } from '@/server/auth/constants';
import { ToastProvider } from '@/components/ui/toast';

const plex = IBM_Plex_Sans_Arabic({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plex',
  display: 'swap',
});
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });

// Multi-tenant: every page depends on the Host (tenant) and the per-request CSP nonce → always dynamic.
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'app' });
  return { title: { default: t('title'), template: `%s · ${t('name')}` }, applicationName: t('name') };
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0E1530' };

export default async function LocaleLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const messages = await getMessages();
  const theme = (await cookies()).get(THEME_COOKIE)?.value === 'dark' ? 'dark' : '';
  // English uses Inter for Latin glyphs with Plex Arabic fallback; Arabic uses Plex for both.
  const fontVars = locale === 'en' ? `${inter.variable} ${plex.variable} font-en` : `${plex.variable} ${inter.variable}`;
  return (
    <html lang={locale} dir={dirOf(locale)} className={`${fontVars} ${theme}`} suppressHydrationWarning>
      <body className="min-h-dvh antialiased">
        <NextIntlClientProvider messages={messages} locale={locale} timeZone="Africa/Cairo">
          <ToastProvider>{children}</ToastProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
