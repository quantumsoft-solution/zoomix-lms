# 08 — Technical Architecture

## 1. Stack (use these unless blocked; record any change in DECISIONS.md)
| Layer | Choice |
|---|---|
| Framework | **Next.js 15 (App Router) + TypeScript (strict)**, React Server Components + Server Actions; route handlers for file upload/download, exports, public API |
| UI | Tailwind CSS v4 + shadcn/ui (Radix) + lucide-react + Recharts; TanStack Table; react-hook-form + zod |
| i18n | next-intl (ar default, en), RTL via `dir` |
| DB / ORM | PostgreSQL 16 + Prisma |
| Auth | Auth.js (credentials: phone/email + password, argon2id hashing), DB sessions, idle timeout |
| Jobs / scheduling | pg-boss (reminders, overdue marking, KPI calc, certificate eligibility, emails) |
| Files | S3-compatible (MinIO in docker for dev); signed URLs; virus-scan hook interface (no-op default) |
| PDF | @react-pdf/renderer (or Playwright HTML→PDF if Arabic shaping issues) |
| Excel | exceljs (import & export) |
| Email | Nodemailer SMTP (Mailpit in docker for dev) |
| SMS/WhatsApp | `MessagingChannel` interface + `ConsoleDriver` |
| Tests | Vitest (unit, permission matrix, state machines, conflict engine, KPI calc), Playwright (journeys per role) |
| Tooling | pnpm, ESLint, Prettier, Husky pre-commit, docker-compose (postgres, minio, mailpit) |

## 2. Folder layout
```
src/
  app/[locale]/
    (public)/ page.tsx, programs/, register/, verify/, login/ ...
    app/
      layout.tsx            # shell (sidebar from permissions)
      admin/ manager/ head/ instructor/ reception/ student/
      notifications/ profile/
  components/
    ui/                     # shadcn primitives restyled
    shell/ (Sidebar, Topbar, BranchSwitcher, BottomTabs)
    data/ (DataTable, Filters, ExportButton, StatCard, StatusChip, ModeChip, EmptyState)
    calendar/ attendance/ gradebook/ content/ exam/ forms/
  server/
    auth/ (auth.ts, permissions.ts, scope.ts, session.ts)
    db/ (prisma.ts, repositories/*.ts  ← all reads/writes go through these, scope applied here)
    services/ (registration.ts, groups.ts, schedule/, attendance.ts, content.ts, assessments.ts,
               finalProjects.ts, grades.ts, payments.ts, certificates.ts, kpis.ts, surveys.ts,
               notifications/, reports/)
    schedule/conflicts.ts   # pure conflict engine
    audit/audit.ts          # audit(ctx, {...}) helper, used inside transactions
    jobs/                   # pg-boss workers
    pdf/ excel/ storage/
  lib/ (format.ts money/date/digits, validators/ zod schemas shared client+server)
  messages/ ar.json en.json
prisma/ schema.prisma, migrations/, seed.ts
e2e/ journeys/*.spec.ts
tests/ permissions.test.ts, conflicts.test.ts, grades.test.ts, kpis.test.ts, stateMachines.test.ts
ops/ BACKUP.md, DEPLOY.md, docker-compose.yml
```

## 3. Request pipeline (every server action / route)
1. `getSessionUser()` → 401 if none; check active & not locked; refresh idle timer.
2. Parse input with zod.
3. `assertCan(user, module, action)`.
4. Service call → repository applies `scopeWhere(user, module)`; out-of-scope → NotFound.
5. Mutation in `prisma.$transaction`, with `audit()` inside the same transaction for sensitive modules.
6. Emit domain event → notification jobs.
7. Return typed result; errors mapped to localized messages.

## 4. Security
argon2id; lockout; CSRF protection (Server Actions built-in + same-site cookies); rate limiting on login,
public forms, verify page; secure headers (CSP, HSTS); files private + signed URLs; input sanitization for
rich text (DOMPurify server-side); no PII in logs; HTTPS only in prod; `.env` validation with zod at boot.

## 5. Audit
`audit(tx, { actor, module, action, entityType, entityId, before, after, reason })`. Required for modules:
attendance (edits), grades, payments (incl. void, discounts), KPIs, users/roles/permissions, certificates,
settings, enrollment transfers, prerequisite overrides. Audit table append-only.

## 6. Performance & scale
Indexes on all FK + (branchId, status), (groupId, date), (studentId), (instructorId, startAt).
Server-side pagination everywhere; dashboards via aggregated SQL views or cached queries (revalidate 5 min);
design for 50k students, 100 branches without schema change.

## 7. Environments & deploy
docker-compose for dev. Production: any Node host (VPS with Docker, or Vercel + managed Postgres + S3).
Daily `pg_dump` to object storage with 30-day retention; documented & tested restore (`ops/BACKUP.md`).
