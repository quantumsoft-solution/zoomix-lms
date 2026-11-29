import { getTranslations } from 'next-intl/server';
import { ShieldCheck, ShieldOff } from 'lucide-react';
import { DataTable, Who } from '@/components/ui/table';
import { Avatar } from '@/components/ui/avatar';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { formatDate } from '@/lib/format';
import type { UserRow } from '@/server/services/users';

export async function UsersTable({
  rows,
  locale,
  branches,
  hrefFor,
  showRole = true,
  studentBase,
}: {
  studentBase?: string;
  rows: UserRow[];
  locale: string;
  branches: Map<string, string>;
  hrefFor?: (id: string) => string;
  showRole?: boolean;
}) {
  const t = await getTranslations();
  const name = (u: UserRow) => (locale === 'ar' ? u.nameAr : u.nameEn) || u.email || u.phone || '—';
  return (
    <DataTable
      rows={rows}
      rowKey={(u) => u.id}
      onRowHref={hrefFor ? (u) => hrefFor(u.id) : studentBase ? (u) => (u.studentProfileId ? `${studentBase}/${u.studentProfileId}` : undefined) : undefined}
      empty={<EmptyState title={t('users.emptyTitle')} description={t('users.emptyBody')} />}
      columns={[
        {
          key: 'name',
          header: t('users.col.name'),
          primary: true,
          cell: (u) => <Who avatar={<Avatar name={name(u)} size={32} />} name={name(u)} sub={u.studentCode ? <bdi dir="ltr">{u.studentCode}</bdi> : undefined} />,
        },
        ...(showRole ? [{ key: 'role', header: t('users.col.role'), cell: (u: UserRow) => <Chip tone="primary" dot={false}>{t(`roles.${u.role}`)}</Chip> }] : []),
        {
          key: 'contact',
          header: t('users.col.contact'),
          cell: (u) => (
            <div className="text-small leading-5">
              {u.phone ? <bdi dir="ltr" className="block">{u.phone}</bdi> : null}
              {u.email ? <bdi dir="ltr" className="block text-muted truncate max-w-56">{u.email}</bdi> : null}
            </div>
          ),
        },
        { key: 'branch', header: t('users.col.branch'), cell: (u) => branches.get(u.homeBranchId ?? u.branchId ?? '') ?? '—' },
        {
          key: '2fa',
          header: t('users.col.twoFactor'),
          hideOnMobile: true,
          cell: (u) => (u.totpEnabled ? <ShieldCheck aria-label={t('users.detail.twoFactorOn')} className="size-[18px] text-success" /> : <ShieldOff aria-label={t('users.detail.twoFactorOff')} className="size-[18px] text-subtle" />),
        },
        { key: 'status', header: t('users.col.status'), cell: (u) => <Chip tone={u.isActive ? 'success' : 'gray'}>{u.isActive ? t('common.active') : t('common.inactive')}</Chip> },
        { key: 'last', header: t('users.col.lastLogin'), hideOnMobile: true, cell: (u) => (u.lastLoginAt ? formatDate(u.lastLoginAt, locale, { dateStyle: 'medium' }) : <span className="text-subtle">{t('users.never')}</span>) },
      ]}
    />
  );
}

export async function ListFilters({
  q,
  role,
  status,
  roles,
}: {
  q?: string;
  role?: string;
  status?: string;
  roles?: string[];
}) {
  const t = await getTranslations();
  const sel = 'h-10 rounded-md border border-border-strong bg-surface px-3 pe-9 select-chevron appearance-none bg-no-repeat';
  return (
    <form method="get" className="flex flex-wrap gap-2.5 mb-4">
      <input
        name="q"
        defaultValue={q}
        placeholder={t('users.searchPlaceholder')}
        aria-label={t('common.search')}
        className="h-10 flex-1 min-w-52 rounded-md border border-border-strong bg-surface px-3 outline-none focus:ring-[3px] focus:ring-primary-200"
      />
      {roles ? (
        <select name="role" defaultValue={role ?? ''} aria-label={t('users.col.role')} className={sel}>
          <option value="">{t('users.allRoles')}</option>
          {roles.map((r) => (
            <option key={r} value={r}>
              {t(`roles.${r}`)}
            </option>
          ))}
        </select>
      ) : null}
      <select name="status" defaultValue={status ?? ''} aria-label={t('users.col.status')} className={sel}>
        <option value="">{t('users.allStatuses')}</option>
        <option value="active">{t('common.active')}</option>
        <option value="inactive">{t('common.inactive')}</option>
      </select>
      <button className="h-10 px-4 rounded-md bg-primary-600 text-white font-semibold cursor-pointer">{t('common.apply')}</button>
    </form>
  );
}
