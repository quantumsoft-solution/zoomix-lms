import { getTranslations } from 'next-intl/server';
import { Card, CardHeader, PageHeader } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { formatDate, formatTime } from '@/lib/format';
import { scopeWhere } from '@/server/auth/scope';
import { getSettings } from '@/server/settings';
import { roomBookings } from '@/server/services/schedule';
import type { UserCtx } from '@/server/ctx';
import { BookRoomForm } from './book-room-form';

export async function RoomsPage({ ctx, locale, branchId }: { ctx: UserCtx; locale: string; branchId?: string | null }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const tz = (await getSettings(ctx.db, ctx.academyId))['academy.timezone'];
  const rooms = await ctx.db.room.findMany({ where: { AND: [scopeWhere(ctx.user, 'schedule', 'room'), { isActive: true, deletedAt: null }, branchId ? { branchId } : {}] }, include: { branch: true }, orderBy: [{ branchId: 'asc' }, { name: 'asc' }], take: 200 });
  const branchIds = [...new Set(rooms.map((r) => r.branchId))];
  const from = new Date();
  const to = new Date(Date.now() + 14 * 86400_000);
  const bookings = (await Promise.all(branchIds.map((b) => roomBookings(ctx, { branchId: b, from, to })))).flat();
  return (
    <>
      <PageHeader title={t('nav.rooms')} />
      <Card className="mb-4"><CardHeader title={t('sch.bookRoom')} /><BookRoomForm rooms={rooms.map((r) => ({ id: r.id, label: `${ar ? r.branch.nameAr : r.branch.nameEn} · ${ar ? r.name : (r.nameEn ?? r.name)} (${r.capacity})` }))} /></Card>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {rooms.map((r) => {
          const list = bookings.filter((b) => b.roomId === r.id);
          return (
            <Card key={r.id}>
              <CardHeader title={ar ? r.name : (r.nameEn ?? r.name)} sub={`${ar ? r.branch.nameAr : r.branch.nameEn} · ${t('branches.seats', { count: r.capacity })}`} />
              <ul className="text-small max-h-64 overflow-y-auto">
                {list.length === 0 ? <li className="text-muted">{t('sch.noSessions')}</li> : null}
                {list.map((b) => (
                  <li key={b.id} className="flex items-center gap-2 py-1.5 border-b border-border last:border-0">
                    <span className="num text-muted w-36 shrink-0">{formatDate(b.startAt, locale, { weekday: 'short', day: 'numeric', month: 'short' }, tz)} {formatTime(b.startAt, locale, tz)}</span>
                    <span className="flex-1 truncate">{b.session?.group.code ? <bdi dir="ltr">{b.session.group.code}</bdi> : b.title}</span>
                    <Chip tone={b.purpose === 'SESSION' ? 'primary' : 'info'} dot={false}>{t(`sch.purposes.${b.purpose === 'SESSION' ? 'MAKEUP' : b.purpose}`)}</Chip>
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}
      </div>
    </>
  );
}
