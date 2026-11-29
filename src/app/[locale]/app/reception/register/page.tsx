import { getTranslations, setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { PageHeader } from '@/components/ui/card';
import { getSettings } from '@/server/settings';
import { listPrograms } from '@/server/services/programs';
import { scopeWhere } from '@/server/auth/scope';
import { RegistrationWizard } from '@/components/registration/registration-wizard';

export default async function RegisterPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ request?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'reception', 'registration', 'create');
  const t = await getTranslations();
  const ar = locale === 'ar';
  const [programs, settings] = await Promise.all([listPrograms(ctx), getSettings(ctx.db, ctx.academyId)]);
  const { request } = await searchParams;
  const req = request ? await ctx.db.registrationRequest.findFirst({ where: { AND: [scopeWhere(ctx.user, 'registration', 'registrationRequest'), { id: request }] } }) : null;
  return (
    <>
      <PageHeader title={t('reg.title')} />
      <RegistrationWizard
        base={`/${locale}/app/reception`}
        maxDiscount={settings['discount.maxWithoutApprovalPercent']}
        canOverride={false}
        prefill={req ? { requestId: req.id, name: req.name, phone: req.phone, email: req.email, programId: req.programId } : undefined}
        programs={programs.filter((p) => p.isActive).map((p) => ({ id: p.id, label: `${p.code} · ${ar ? p.nameAr : p.nameEn}`, levels: p.levels.filter((l) => l.isActive).map((l) => ({ id: l.id, label: ar ? l.nameAr : l.nameEn, price: l.price })) }))}
      />
    </>
  );
}
