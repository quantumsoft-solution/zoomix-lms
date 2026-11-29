import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';

export async function AuthFrame({ title, subtitle, children, foot }: { title: string; subtitle?: string; children: ReactNode; foot?: ReactNode }) {
  const t = await getTranslations();
  return (
    <div className="min-h-dvh grid grid-cols-1 lg:grid-cols-[1fr_520px]">
      <section className="hidden lg:flex flex-col justify-between bg-ink-900 text-white p-12 relative overflow-hidden">
        <div className="flex items-center gap-3">
          <div className="size-11 rounded-[12px] grid place-items-center text-accent-500 font-bold text-2xl bg-[linear-gradient(135deg,var(--primary-500),var(--primary-700))]">
            {'Z'}
          </div>
          <div>
            <b className="block text-lg">{t('app.name')}</b>
            <small className="text-nav-muted">{t('app.nameLatin')}</small>
          </div>
        </div>
        <div className="max-w-lg">
          <h2 className="text-display font-bold">{t('auth.sideTitle')}</h2>
          <p className="text-nav mt-3">{t('auth.sideBody')}</p>
        </div>
        <div aria-hidden className="absolute -bottom-24 -end-24 size-80 rounded-full bg-primary-600/30 blur-3xl" />
        <div aria-hidden className="absolute top-24 end-16 size-24 rounded-full bg-accent-500/80" />
      </section>
      <section className="flex flex-col justify-center px-4 sm:px-12 py-10 bg-bg">
        <div className="w-full max-w-[400px] mx-auto">
          <div className="lg:hidden flex items-center gap-2.5 mb-8">
            <div className="size-10 rounded-[11px] grid place-items-center text-accent-500 font-bold text-xl bg-[linear-gradient(135deg,var(--primary-500),var(--primary-700))]">
              {'Z'}
            </div>
            <b className="text-h3">{t('app.name')}</b>
          </div>
          <h1 className="text-h1 font-bold">{title}</h1>
          {subtitle ? <p className="text-muted mt-1 mb-6">{subtitle}</p> : <div className="mb-6" />}
          {children}
          {foot ? <div className="mt-6 text-small text-muted">{foot}</div> : null}
        </div>
      </section>
    </div>
  );
}
