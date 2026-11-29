'use client';
import * as React from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { DoorOpen, MapPin, Pencil, Plus, Video } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { Dialog, Drawer } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/input';
import { useAction } from '@/components/forms/use-action';
import { saveBranchAction, saveRoomAction, setTravelAction } from '@/app/[locale]/app/branches-actions';

type Room = { id: string; branchId: string; name: string; nameEn: string | null; capacity: number; type: 'CLASSROOM' | 'LAB' | 'STUDIO'; equipment: string[]; isActive: boolean };
type Branch = { id: string; code: string; nameAr: string; nameEn: string; address: string | null; phone: string | null; mapUrl: string | null; isOnline: boolean; isActive: boolean; rooms: Room[]; travelFrom: { toBranchId: string; minutes: number }[] };

export function BranchesManager({ branches, canEdit, locale }: { branches: Branch[]; canEdit: boolean; locale: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [editBranch, setEditBranch] = React.useState<Partial<Branch> | null>(null);
  const [editRoom, setEditRoom] = React.useState<Partial<Room> | null>(null);
  const sb = useAction(saveBranchAction, { successMessage: t('branches.saved') });
  const sr = useAction(saveRoomAction, { successMessage: t('branches.saved') });
  const st = useAction(setTravelAction, { successMessage: t('branches.saved') });
  const name = (b: { nameAr: string; nameEn: string }) => (locale === 'ar' ? b.nameAr : b.nameEn);
  const physical = branches.filter((b) => !b.isOnline && b.isActive);

  return (
    <div className="flex flex-col gap-4">
      {canEdit ? (
        <div className="flex justify-end"><Button onClick={() => setEditBranch({ isActive: true, isOnline: false })}><Plus />{t('branches.newBranch')}</Button></div>
      ) : null}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {branches.map((b) => (
          <Card key={b.id} className={b.isActive ? '' : 'opacity-60'}>
            <CardHeader
              title={<span className="flex items-center gap-2">{b.isOnline ? <Video className="size-5 text-mode-online" /> : <MapPin className="size-5 text-primary-600" />}{name(b)} <bdi dir="ltr" className="text-caption text-muted font-semibold">{b.code}</bdi></span>}
              sub={b.address ?? undefined}
              action={canEdit ? <Button size="sm" variant="ghost" aria-label={t('branches.editBranch')} onClick={() => setEditBranch(b)}><Pencil /></Button> : undefined}
            />
            {!b.isOnline ? (
              <>
                <ul className="flex flex-col">
                  {b.rooms.length === 0 ? <li className="text-muted text-small">{t('branches.noRooms')}</li> : null}
                  {b.rooms.map((r) => (
                    <li key={r.id} className="flex items-center gap-3 py-2 border-b border-border last:border-0">
                      <DoorOpen className="size-[18px] text-muted" />
                      <span className="flex-1 font-medium">{locale === 'en' && r.nameEn ? r.nameEn : r.name}</span>
                      <Chip tone="gray" dot={false}>{t(`branches.types.${r.type}`)}</Chip>
                      <span className="text-small text-muted num w-20 text-end">{t('branches.seats', { count: r.capacity })}</span>
                      {!r.isActive ? <Chip tone="gray">{t('branches.inactiveRoom')}</Chip> : null}
                      {canEdit ? <Button size="sm" variant="ghost" aria-label={t('branches.editRoom')} onClick={() => setEditRoom(r)}><Pencil /></Button> : null}
                    </li>
                  ))}
                </ul>
                {canEdit ? <Button size="sm" variant="secondary" className="mt-3" onClick={() => setEditRoom({ branchId: b.id, isActive: true, type: 'CLASSROOM', equipment: [] })}><Plus />{t('branches.newRoom')}</Button> : null}
              </>
            ) : null}
          </Card>
        ))}
      </div>

      {physical.length > 1 ? (
        <Card>
          <CardHeader title={t('branches.travelTitle')} sub={t('branches.travelNote')} />
          <div className="flex flex-col gap-2">
            {physical.flatMap((a, i) => physical.slice(i + 1).map((b) => ({ a, b }))).map(({ a, b }) => {
              const cur = a.travelFrom.find((x) => x.toBranchId === b.id)?.minutes;
              return (
                <form
                  key={`${a.id}-${b.id}`}
                  className="flex flex-wrap items-center gap-3"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const minutes = Number(new FormData(e.currentTarget).get('minutes'));
                    if ((await st.run({ fromBranchId: a.id, toBranchId: b.id, minutes })).ok) router.refresh();
                  }}
                >
                  <span className="flex-1 min-w-48 font-medium">{name(a)} ↔ {name(b)}</span>
                  <Input name="minutes" type="number" min={0} max={600} defaultValue={cur ?? ''} aria-label={t('branches.travel')} className="w-28" disabled={!canEdit} />
                  {canEdit ? <Button size="sm" variant="secondary" disabled={st.pending}>{t('common.save')}</Button> : null}
                </form>
              );
            })}
          </div>
        </Card>
      ) : null}

      <Dialog open={!!editBranch} onOpenChange={(o) => !o && setEditBranch(null)}>
        {editBranch ? (
          <Drawer title={editBranch.id ? t('branches.editBranch') : t('branches.newBranch')} closeLabel={t('common.close')}>
            <form
              className="flex flex-col gap-4"
              onSubmit={async (e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                const r = await sb.run({
                  id: editBranch.id,
                  code: String(fd.get('code') ?? ''),
                  nameAr: String(fd.get('nameAr') ?? ''),
                  nameEn: String(fd.get('nameEn') ?? ''),
                  address: String(fd.get('address') ?? '') || undefined,
                  phone: String(fd.get('phone') ?? '') || undefined,
                  mapUrl: String(fd.get('mapUrl') ?? ''),
                  isOnline: fd.get('isOnline') === 'on',
                  isActive: fd.get('isActive') === 'on',
                });
                if (r.ok) { setEditBranch(null); router.refresh(); }
              }}
            >
              <Field label={t('branches.code')} htmlFor="b-code" required><Input id="b-code" name="code" defaultValue={editBranch.code} dir="ltr" maxLength={6} required /></Field>
              <Field label={t('common.nameAr')} htmlFor="b-ar" required><Input id="b-ar" name="nameAr" defaultValue={editBranch.nameAr} required /></Field>
              <Field label={t('common.nameEn')} htmlFor="b-en" required><Input id="b-en" name="nameEn" defaultValue={editBranch.nameEn} dir="ltr" required /></Field>
              <Field label={t('branches.address')} htmlFor="b-addr"><Input id="b-addr" name="address" defaultValue={editBranch.address ?? ''} /></Field>
              <Field label={t('common.phone')} htmlFor="b-phone"><Input id="b-phone" name="phone" defaultValue={editBranch.phone ?? ''} dir="ltr" /></Field>
              <Field label={t('branches.mapUrl')} htmlFor="b-map"><Input id="b-map" name="mapUrl" defaultValue={editBranch.mapUrl ?? ''} dir="ltr" type="url" /></Field>
              <label className="flex items-center gap-2"><input type="checkbox" name="isOnline" defaultChecked={editBranch.isOnline} className="size-4 accent-[var(--primary-600)]" />{t('branches.online')}</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="isActive" defaultChecked={editBranch.isActive} className="size-4 accent-[var(--primary-600)]" />{t('common.active')}</label>
              <div className="flex justify-end"><Button type="submit" disabled={sb.pending}>{t('common.save')}</Button></div>
            </form>
          </Drawer>
        ) : null}
      </Dialog>

      <Dialog open={!!editRoom} onOpenChange={(o) => !o && setEditRoom(null)}>
        {editRoom ? (
          <Drawer title={editRoom.id ? t('branches.editRoom') : t('branches.newRoom')} closeLabel={t('common.close')}>
            <form
              className="flex flex-col gap-4"
              onSubmit={async (e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                const r = await sr.run({
                  id: editRoom.id,
                  branchId: editRoom.branchId!,
                  name: String(fd.get('name') ?? ''),
                  nameEn: String(fd.get('nameEn') ?? '') || undefined,
                  capacity: Number(fd.get('capacity')),
                  type: String(fd.get('type')) as Room['type'],
                  equipment: String(fd.get('equipment') ?? '').split(',').map((x) => x.trim()).filter(Boolean),
                  isActive: fd.get('isActive') === 'on',
                });
                if (r.ok) { setEditRoom(null); router.refresh(); }
              }}
            >
              <Field label={t('branches.roomName')} htmlFor="r-name" required><Input id="r-name" name="name" defaultValue={editRoom.name} required /></Field>
              <Field label={t('branches.roomNameEn')} htmlFor="r-en"><Input id="r-en" name="nameEn" defaultValue={editRoom.nameEn ?? ''} dir="ltr" /></Field>
              <Field label={t('common.capacity')} htmlFor="r-cap" required><Input id="r-cap" name="capacity" type="number" min={1} max={500} defaultValue={editRoom.capacity} required /></Field>
              <Field label={t('branches.roomType')} htmlFor="r-type">
                <Select id="r-type" name="type" defaultValue={editRoom.type}>
                  {(['CLASSROOM', 'LAB', 'STUDIO'] as const).map((x) => <option key={x} value={x}>{t(`branches.types.${x}`)}</option>)}
                </Select>
              </Field>
              <Field label={t('branches.equipment')} htmlFor="r-eq"><Input id="r-eq" name="equipment" defaultValue={(editRoom.equipment ?? []).join(', ')} dir="ltr" /></Field>
              <label className="flex items-center gap-2"><input type="checkbox" name="isActive" defaultChecked={editRoom.isActive} className="size-4 accent-[var(--primary-600)]" />{t('common.active')}</label>
              <div className="flex justify-end"><Button type="submit" disabled={sr.pending}>{t('common.save')}</Button></div>
            </form>
          </Drawer>
        ) : null}
      </Dialog>
    </div>
  );
}
