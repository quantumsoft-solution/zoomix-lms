# CLAUDE.md — ZOOMIX Academy LMS

You are building **ZOOMIX Academy LMS**: one web system that combines a Learning Management System
(content, assessment, progress) with a Training-Center Management System (registration, scheduling,
rooms, attendance, payments) across **multiple branches** and **in-person / online / hybrid** delivery.

This file is the entry point. Read it fully, then read every file in `docs/` in numeric order before
writing code. The docs are the source of truth; if two docs disagree, the lower number wins, and
`docs/02-roles-permissions.md` always wins on anything about access.

## Reading order
1. `docs/01-product-overview.md` — what we build, for whom, scenario
2. `docs/02-roles-permissions.md` — 6 roles, scopes, full permission matrix, segregation of duties
3. `docs/03-user-journeys.md` — end-to-end workflow and per-role scenarios
4. `docs/04-data-model.md` — entities, fields, relations, state machines
5. `docs/05-modules-spec.md` — 18 modules: business rules + acceptance criteria
6. `docs/06-screens-sitemap.md` — every screen per role, what it shows, actions
7. `docs/07-design-system.md` — brand, tokens, typography, components, RTL rules
8. `docs/08-tech-architecture.md` — stack, folder layout, RBAC enforcement, audit, i18n
9. `docs/09-kpis-reports.md` — KPI formulas, reports, exports
10. `docs/10-implementation-plan.md` — phases, task order, Definition of Done
11. `docs/11-seed-data.md` — demo data to seed
12. `docs/12-security.md` — security standard (OWASP ASVS L2), auth/2FA, headers, verification pipeline, Security Gate
13. `docs/13-scalability.md` — scale targets, DB/indexing/pagination rules, jobs, budgets, Scalability Gate
14. `docs/14-reliability.md` — integrity, idempotency, jobs/DLQ, backups (RPO/RTO), observability, Reliability Gate
15. `docs/15-multi-tenancy.md` — SaaS tenancy: academyId everywhere, RLS, tenant resolution, PLATFORM_ADMIN, isolation tests
- `design/preview.html` — open in a browser: the visual reference for look & feel. Match it.

## Non-negotiable rules
1. **Authorization is enforced on the server, always.** Every query and mutation goes through the
   permission layer (`can()` + scope filter). Hiding a button is UX, not security.
2. **Scope filtering is automatic.** A Receptionist query never returns other branches; an Instructor
   query never returns other instructors' groups; a Student query returns only self. Implement this
   in one data-access layer, not per page.
3. **Audit every sensitive change**: attendance edits, grades, payments, discounts, KPI definitions &
   results, permissions/roles, certificate approvals, settings. Store user, time, entity, before, after, reason.
4. **Segregation of duties** (enforce in code, test it):
   - Instructor enters grades → Head of Instructors approves → only then the student sees them.
   - Instructor evaluates final project → Head approves.
   - Instructor uploads content → Head approves → only then students see it (respecting release date).
   - Receptionist records payments and has **zero** access to academic data (grades, exams, content).
5. **Data is entered once.** Student, Group and Session are the central records; everything links to them.
6. **Arabic first, RTL first**, English as a full second language. Every string goes through i18n.
   Use logical CSS properties (`ms-`, `me-`, `ps-`, `pe-`, `start`, `end`) — never `left/right`.
7. **Mobile + desktop.** Every screen must work at 360px width.
8. **No online payment gateway** in this phase. Payments are recorded manually.
9. **No dependency on a specific video provider.** Sessions store a meeting link + optional recording link.
10. **No phase is done until it passes the Security, Scalability and Reliability Gates (docs/12–14), and
    multi-tenant isolation tests (docs/15) are green.** Every phase report ends with
    `Security Gate X/7 · Scalability Gate X/6 · Reliability Gate X/5 · Tenant isolation: pass/fail`.
11. **Every query runs in a tenant context.** Services receive a `TenantCtx`; `scopeWhere` includes `academyId`;
    PostgreSQL RLS backs it up. Never use the root Prisma client outside `src/server/db` / `src/server/platform`.
12. Money is stored as integer minor units (piasters) + currency code. Dates stored in UTC, displayed
    in the academy timezone (setting, default `Africa/Cairo`).

## How to work
- Build **phase by phase** as in `docs/10-implementation-plan.md`. Do not start a phase before the
  previous one passes its Definition of Done.
- At the start of each phase write a short plan in `PROGRESS.md` (create it), then tick items as you go.
- After each module: run typecheck, lint, tests. Write tests for permission rules and state machines
  first — they are the core risk.
- Keep seed data (`docs/11-seed-data.md`) working at all times so every role can log in and see real-looking data.
- If something is genuinely ambiguous, choose the simplest option consistent with the docs, record the
  decision in `DECISIONS.md`, and continue. Don't stop to ask unless it's irreversible.
- Never commit secrets. Use `.env.example`.

## Commands (set these up in Phase 0)
```
pnpm dev            # run app
pnpm db:migrate     # prisma migrate dev
pnpm db:seed        # seed demo data
pnpm test           # vitest (unit + permission tests)
pnpm test:e2e       # playwright (role journeys)
pnpm lint && pnpm typecheck
```
