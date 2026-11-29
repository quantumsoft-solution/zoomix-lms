import { getReceipt } from '@/server/services/payments';
import { getSettings } from '@/server/settings';
import type { UserCtx } from '@/server/ctx';
import { ReceiptView } from './receipt-view';

export async function ReceiptPage({ ctx, locale, id }: { ctx: UserCtx; locale: string; id: string }) {
  const [data, s] = await Promise.all([getReceipt(ctx, id), getSettings(ctx.db, ctx.academyId)]);
  return (
    <ReceiptView
      data={data}
      locale={locale}
      tz={s['academy.timezone']}
      academyName={locale === 'ar' ? s['academy.nameAr'] : s['academy.nameEn']}
      footer={locale === 'ar' ? s['finance.receiptFooterAr'] : s['finance.receiptFooterEn']}
    />
  );
}
