import type { ReactNode } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { Card, CardHeader, PageHeader } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { Avatar } from '@/components/ui/avatar';
import { getUser } from '@/server/services/users';
import { branchOptions, headOptions } from '@/server/services/lookups';
import { formatDate } from '@/lib/format';
import { UserAccessForm, UserSecurityActions } from '@/components/users/user-access-form';
import { HandoverLink } from '@/components/users/handover-link';
import { A } from '@/components/ui/a';

export default async function UserDetail({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'admin', 'users', 'update');
  const t = await getTranslations();
  const [u, branches, heads] = await Promise.all([getUser(ctx, id), branchOptions(ctx, locale), headOptions(ctx, locale)]);
  const name = (locale === 'ar' ? u.nameAr : u.nameEn) || u.email || '—';
  const rows: [string, ReactNode][] = [
    [t('users.col.role'), t(`roles.${u.role}`)],
    [t('common.phone'), u.phone ? <bdi dir="ltr">{u.phone}</bdi> : '—'],
    [t('common.email'), u.email ? <bdi dir="ltr">{u.email}</bdi> : '—'],
    [t('users.col.branch'), branches.find((b) => b.id === (u.homeBranchId ?? u.branchId))?.name ?? '—'],
    [t('users.col.twoFactor'), u.totpEnabled ? t('users.detail.twoFactorOn') : t('users.detail.twoFactorOff')],
    [t('users.col.lastLogin'), u.lastLoginAt ? formatDate(u.lastLoginAt, locale, { dateStyle: 'medium', timeStyle: 'short' }) : t('users.never')],
    [t('users.detail.created'), formatDate(u.createdAt, locale)],
  ];
  if (u.studentCode) rows.unshift([t('users.detail.studentCode'), <bdi key="c" dir="ltr">{u.studentCode}</bdi>]);
  return (
    <>
      <PageHeader
        title={name}
        description={t(`roles.${u.role}`)}
        actions={<A className="text-primary-600 font-medium" href={`/${locale}/app/admin/users`}>{t('common.backToList')}</A>}
      />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_1.4fr]">
        <Card>
          <div className="flex items-center gap-3 mb-4">
            <Avatar name={name} size={48} />
            <div>
              <b className="block text-h3">{name}</b>
              <Chip tone={u.isActive ? 'success' : 'gray'}>{u.isActive ? t('common.active') : t('common.inactive')}</Chip>
            </div>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5">
            {rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted text-small">{k}</dt>
                <dd className="font-medium min-w-0 break-words">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader title={t('users.detail.access')} />
            <UserAccessForm
              user={{
                id: u.id,
                role: u.role,
                branchId: u.branchId,
                isActive: u.isActive,
                supervisesAll: u.supervisesAll,
                supervisorId: u.instructor?.supervisorId ?? null,
                isStudent: u.role === 'STUDENT',
              }}
              branches={branches.map((b) => ({ id: b.id, name: b.name }))}
              heads={heads.filter((h) => h.id !== u.id)}
            />
          </Card>
          {!u.lastLoginAt && u.isActive ? (
            <Card>
              <CardHeader title={t('users.handover.title')} />
              <HandoverLink userId={u.id} phone={u.phone} />
            </Card>
          ) : null}
          <Card>
            <CardHeader title={t('users.detail.security')} />
            <UserSecurityActions userId={u.id} />
          </Card>
        </div>
      </div>
    </>
  );
}
