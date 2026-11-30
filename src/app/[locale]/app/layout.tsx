import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { requireUserCtx } from '@/server/auth/session';
import { bottomTabsFor, navFor, ROLE_BASE } from '@/lib/nav';
import { scopeOf } from '@/server/auth/permissions';
import { getBranchFilter } from '@/server/branch-filter';
import { THEME_COOKIE } from '@/server/auth/constants';
import { AppShell } from '@/components/shell/app-shell';
import { StepUpProvider } from '@/components/forms/use-action';
import { navBadges } from '@/server/services/badges';
import { supportGrant } from '@/server/platform/support';
import { relevantWindows } from '@/server/platform/maintenance';

export default async function AppLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { user, ctx } = await requireUserCtx(locale);
  const { db } = ctx;
  const t = await getTranslations('roles');
  const name = locale === 'ar' ? user.nameAr : user.nameEn;
  const base = `/${locale}/app/${ROLE_BASE[user.role]}`;

  const allScope = scopeOf(user, 'branches') === 'ALL';
  const [branches, unread, fixedBranch, badges] = await Promise.all([
    allScope ? db.branch.findMany({ where: { academyId: user.academyId, isActive: true }, orderBy: { code: 'asc' }, take: 200 }) : null,
    db.notification.count({ where: { academyId: user.academyId, userId: user.id, readAt: null } }),
    user.role === 'RECEPTIONIST' && user.branchId ? db.branch.findFirst({ where: { academyId: user.academyId, id: user.branchId } }) : null,
    navBadges(ctx),
  ]);
  const branchId = await getBranchFilter(user);
  const grant = user.impersonatorId ? await supportGrant(user.impersonationGrantId) : null;
  const windows = await relevantWindows(user.academyId).catch(() => []);
  const dark = (await cookies()).get(THEME_COOKIE)?.value === 'dark';
  const homeKey = user.role === 'STUDENT' ? 'home' : user.role === 'INSTRUCTOR' ? 'today' : 'dashboard';

  return (
    <AppShell
      sidebar={{ items: navFor(user.role, locale), badges, user: { name, roleLabel: t(user.role) }, homeHref: base, homeKey }}
      topbar={{
        branches: branches?.map((b) => ({ id: b.id, name: locale === 'ar' ? b.nameAr : b.nameEn })) ?? null,
        branchId,
        fixedBranchName: fixedBranch ? (locale === 'ar' ? fixedBranch.nameAr : fixedBranch.nameEn) : null,
        unread,
        user: { name, roleLabel: t(user.role) },
        notificationsHref: `/${locale}/app/notifications`,
        profileHref: `/${locale}/app/profile`,
        dark,
      }}
      bottomTabs={bottomTabsFor(user.role, locale)}
      impersonation={user.impersonatorId ? { active: true, endsAt: grant?.expiresAt.toISOString() ?? null } : null}
      maintenance={windows.map((w) => ({ startsAt: w.startsAt.toISOString(), endsAt: w.endsAt.toISOString(), message: locale === 'ar' ? w.messageAr : w.messageEn, readOnly: w.readOnly, active: w.startsAt.getTime() <= Date.now() }))}
    >
      <StepUpProvider needsCode={user.totpEnabled}>{children}</StepUpProvider>
    </AppShell>
  );
}
