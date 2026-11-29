import { guardedRoute, fileResponse } from '@/server/core/route';
import { MIGRATION_KINDS, migrationTemplate, type MigrationKind } from '@/server/services/data-migration';

export const dynamic = 'force-dynamic';

export const GET = guardedRoute({ module: 'groups', action: 'create' }, async (ctx, req) => {
  const kind = new URL(req.url).searchParams.get('kind') as MigrationKind;
  if (ctx.user.role !== 'ADMIN' || !MIGRATION_KINDS.includes(kind)) return new Response('Not found', { status: 404 });
  return fileResponse(await migrationTemplate(kind), `migration-${kind}-template.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
});
