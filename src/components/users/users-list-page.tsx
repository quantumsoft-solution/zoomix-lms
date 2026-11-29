import { getTranslations } from 'next-intl/server';
import { Plus, Upload } from 'lucide-react';
import { Card, PageHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { listUsersSchema } from '@/lib/validators/users';
import { listUsers } from '@/server/services/users';
import { branchNameMap } from '@/server/services/lookups';
import type { UserCtx } from '@/server/ctx';
import { ListFilters, UsersTable } from './users-table';
import { A } from '@/components/ui/a';

/** Shared list page (admin users / manager & reception students). Server-side keyset pagination. */
export async function UsersListPage({
  ctx,
  locale,
  sp,
  base,
  studentsOnly,
  canCreate,
  canImport,
  detailHref,
}: {
  ctx: UserCtx;
  locale: string;
  sp: Record<string, string | undefined>;
  base: string;
  studentsOnly: boolean;
  canCreate: boolean;
  canImport?: boolean;
  detailHref?: (id: string) => string;
}) {
  const t = await getTranslations();
  const f = listUsersSchema.parse({ ...sp, role: studentsOnly ? 'STUDENT' : sp.role || undefined, status: sp.status || undefined, q: sp.q || undefined });
  const [page, branches] = await Promise.all([listUsers(ctx, f), branchNameMap(ctx, locale)]);
  const nextHref = page.nextCursor ? `${base}?${new URLSearchParams({ ...(sp as Record<string, string>), cursor: page.nextCursor }).toString()}` : null;
  return (
    <>
      <PageHeader
        title={studentsOnly ? t('users.studentsTitle') : t('users.title')}
        description={studentsOnly ? t('users.studentsSubtitle') : t('users.subtitle')}
        actions={
          <>
            {canImport ? <Button asChild variant="secondary"><A href={`${base}/import`}><Upload />{t('users.importAction')}</A></Button> : null}
            {canCreate ? <Button asChild><A href={`${base}/new`}><Plus />{studentsOnly ? t('users.newStudent') : t('users.new')}</A></Button> : null}
          </>
        }
      />
      <ListFilters q={sp.q} role={sp.role} status={sp.status} roles={studentsOnly ? undefined : ['ADMIN', 'MANAGER', 'HEAD_INSTRUCTOR', 'INSTRUCTOR', 'RECEPTIONIST', 'STUDENT']} />
      <Card className="p-5">
        <UsersTable rows={page.items} locale={locale} branches={branches} hrefFor={detailHref} showRole={!studentsOnly} studentBase={studentsOnly ? base : undefined} />
        {nextHref ? (
          <div className="flex justify-center mt-4">
            <Button asChild variant="secondary"><A href={nextHref}>{t('users.loadMore')}</A></Button>
          </div>
        ) : null}
      </Card>
    </>
  );
}
