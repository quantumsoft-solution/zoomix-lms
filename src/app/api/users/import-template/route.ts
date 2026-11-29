import { guardedRoute, fileResponse } from '@/server/core/route';
import { importTemplate } from '@/server/services/users-import';

export const dynamic = 'force-dynamic';

export const GET = guardedRoute({ module: 'users', action: 'create' }, async () =>
  fileResponse(await importTemplate(), 'users-import-template.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
);
