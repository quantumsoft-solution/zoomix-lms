import { getTranslations } from 'next-intl/server';
import { Card, PageHeader } from '@/components/ui/card';
import { branchOptions, headOptions } from '@/server/services/lookups';
import type { UserCtx } from '@/server/ctx';
import { UserCreateForm } from './user-create-form';
import { A } from '@/components/ui/a';

export async function UserNewPage({ ctx, locale, base, studentsOnly }: { ctx: UserCtx; locale: string; base: string; studentsOnly: boolean }) {
  const t = await getTranslations();
  const [branches, heads] = await Promise.all([branchOptions(ctx, locale), studentsOnly ? Promise.resolve([]) : headOptions(ctx, locale)]);
  const fixed = ctx.user.role === 'RECEPTIONIST' ? branches.find((b) => b.id === ctx.user.branchId) ?? null : null;
  return (
    <>
      <PageHeader title={studentsOnly ? t('users.newStudent') : t('users.new')} actions={<A className="text-primary-600 font-medium" href={base}>{t('common.backToList')}</A>} />
      <Card className="max-w-3xl">
        <UserCreateForm
              roles={studentsOnly ? ['STUDENT'] : ['STUDENT', 'INSTRUCTOR', 'RECEPTIONIST', 'HEAD_INSTRUCTOR', 'MANAGER', 'ADMIN']}
              branches={branches.filter((b) => !b.isOnline || !studentsOnly).map((b) => ({ id: b.id, name: b.name }))}
              heads={heads}
              fixedBranch={fixed ? { id: fixed.id, name: fixed.name } : null}
              doneBase={base}
              toDetail={!studentsOnly}
            />
      </Card>
    </>
  );
}
