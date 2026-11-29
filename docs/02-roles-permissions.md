# 02 — Roles, Scopes & Permission Matrix

This document is authoritative for access. Implement it as **data + code** in `src/server/auth/permissions.ts`
and cover every cell with a test.

## 1. Roles
Academy roles (tenant-scoped, docs/15): `ADMIN`, `MANAGER`, `HEAD_INSTRUCTOR`, `INSTRUCTOR`, `RECEPTIONIST`, `STUDENT`.
Platform role (outside any academy): `PLATFORM_ADMIN` — QuantumSoft operators (see §7).
Every academy user belongs to exactly one academy (`User.academyId`); all scopes below are *within* that academy.
A user has exactly **one role** (keep it simple). Receptionists have exactly one `branchId`.
Instructors have a `supervisorId` → a Head of Instructors (nullable = supervised by all heads).

## 2. Scopes
| Scope | Meaning | Applied to |
|---|---|---|
| `PLATFORM` | Platform registry only (academies, plans, usage aggregates). No tenant rows. | Platform Admin |
| `ALL` | All branches, all records **of the user's academy** | Admin, Manager, Head (for branches/schedules view) |
| `BRANCH` | Only records whose `branchId = user.branchId` | Receptionist |
| `SUPERVISED` | Instructors where `supervisorId = user.id` (or all if head has `supervisesAll`), plus their groups/courses | Head of Instructors |
| `OWN_GROUPS` | Groups where `instructorId = user.id`, and their sessions, students, content, assessments | Instructor |
| `SELF` | Records belonging to `user.id` (student's enrollments, groups, grades, dues) | Student |

Implementation: `scopeWhere(user, module, entity)` returns a Prisma `where` fragment — always including
`academyId = user.academyId` — merged into every query by the repository layer; PostgreSQL RLS enforces the
academy boundary again at the database (docs/15 §4). A request for an out-of-scope ID returns **404** (not 403) to avoid leaking existence.

## 3. Actions vocabulary
`view`, `create`, `update`, `delete`, `approve`, `reject`, `record`, `grade`, `submit`, `nominate`, `issue`,
`print`, `export`, `assign`, `book`, `message`.

## 4. Permission matrix (from the proposal — authoritative)
"Full" = all actions in scope. "—" = no access (route hidden + API 404).

| Module | Admin | Manager | Head of Instructors | Instructor | Receptionist | Student |
|---|---|---|---|---|---|---|
| Users & roles | Full | View | — | — | Add students only (own branch) | Own profile |
| Branches & rooms | Full | Full | View | — | View (own branch) | — |
| Programs & courses | Full | Full | Academic content (levels, session plans, rubrics, final-project briefs, prerequisites) | Assigned courses (view) | View | Enrolled courses |
| Registration & admissions | Full | Full | — | — | Full (own branch) | Submit request |
| Groups (batches) | Full | Full | Assign instructors | Own groups (view) | Place students (own branch) | Own group |
| Schedules, rooms & online sessions | Full | Full | Instructor schedules (view all, edit instructor assignment) | Own schedule (+ add meeting/recording links to own sessions, request makeup) | Book rooms (own branch) | Own schedule |
| Attendance | Edit (audited) | View | Own instructors (view) | Record (own groups) | View (own branch) + manual entry with reason (audited) | Own record |
| Learning content | Full | View | Approve / reject | Upload & edit (own courses) | — | Available to them (approved + released + own group) |
| Assignments & exams | View | View | Review | Create & grade | — | Submit & take |
| Final projects | View | View | Approve | Evaluate (own groups) | — | Submit |
| Grades | Edit (audited) | View | Approve | Enter (own groups) | — | Own grades (approved only) |
| Payments & installments | Full | Full | — | — | Record & receipts (own branch) | Own dues |
| Certificates | Full | Approve | Nominate | — | Print & hand over (own branch) | View & download (own) |
| Communication & notifications | Full | Announcements (all) | To instructors | To own groups | Operational messages (own branch) | Receive & message own instructor |
| Reports & dashboards | Full | Full | Instructor & academic reports | Own groups | Operational reports (own branch) | Own progress |
| Instructor KPIs | View | View | Define & review | Own results (view) | — | — |
| Instructor surveys | View | View | Full | Own results (aggregated, anonymous) | — | Submit |
| Settings & audit log | Full | View log | — | — | — | — |

Notes / interpretations (keep consistent):
- Receptionist "View" on attendance includes seeing attendance status and rates of own-branch students
  (needed for absence alerts) but **not** grades. The manual entry exception requires a `reason` field.
- Receptionist must never reach any endpoint returning grades, exam content, submissions, content files, KPI
  or survey data. Add a test that crawls all API routes as a receptionist and asserts this.
- Student "message own instructor": only instructors of groups the student is currently enrolled in.
- Surveys are **anonymous to instructors** (aggregates only, minimum 3 responses before showing). Head sees
  per-response but without student identity unless `surveys.anonymous=false` setting.
- Manager "Approve" on certificates; Admin also may approve (Full) — log it.
- Admin "Edit (audited)" on attendance and grades: an edit after approval requires a reason and creates an
  audit entry; editing an approved grade sets it back to `APPROVED` with `amended=true` (no re-approval loop).

## 5. Segregation of duties (enforce + test)
| Flow | Maker | Checker | Visible to student when |
|---|---|---|---|
| Grades | Instructor (`DRAFT → SUBMITTED`) | Head (`SUBMITTED → APPROVED / RETURNED`) | `APPROVED` |
| Final project result | Instructor evaluates on rubric | Head approves | `APPROVED` |
| Content | Instructor uploads (`DRAFT → PENDING`) | Head (`PENDING → APPROVED / REJECTED`) | `APPROVED` and `now ≥ releaseAt` |
| Payments | Receptionist records | (Manager views; no academic access for receptionist) | always (own dues) |
| Certificate | Head nominates | Manager approves | `ISSUED` |

A user can never approve their own submission (e.g., an Admin who also entered a grade).

## 7. PLATFORM_ADMIN (QuantumSoft)
| Capability | Access |
|---|---|
| Academies (create, suspend/resume, delete with grace period) | Full |
| Plans & limits (max students, branches, storage) | Full |
| Usage (counts, storage per academy) | View (aggregates only) |
| First-admin invite, DLQ, maintenance windows | Full |
| Impersonate an academy ADMIN | Only with reason + time limit (≤ 60 min) + step-up; audited; banner; academy admins notified |
| Any academy module in §4 (academic, financial, personal data) | **— (none)**, except through an audited impersonation session, where the matrix of the impersonated ADMIN applies |

Platform admins live in `PlatformUser` (not `User`), sign in only on the platform host, and must use TOTP 2FA.

## 8. Code shape
```ts
// src/server/auth/permissions.ts
export type Role = 'ADMIN'|'MANAGER'|'HEAD_INSTRUCTOR'|'INSTRUCTOR'|'RECEPTIONIST'|'STUDENT';
export type Module = 'users'|'branches'|'programs'|'registration'|'groups'|'schedule'|'attendance'
  |'content'|'assessments'|'finalProjects'|'grades'|'payments'|'certificates'|'communication'
  |'reports'|'kpis'|'surveys'|'settings';
export const MATRIX: Record<Role, Partial<Record<Module, { actions: Action[]; scope: Scope }>>> = { ... };
export function can(user: SessionUser, module: Module, action: Action): boolean;
export function scopeWhere(user: SessionUser, module: Module): Prisma.WhereInput;
export function assertCan(...): void // throws ForbiddenError → mapped to 404/403
```
Use the matrix to also generate the sidebar navigation per role (single source of truth).
