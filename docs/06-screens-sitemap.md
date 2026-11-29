# 06 — Screens & Sitemap

Routes use Next.js App Router with locale prefix: `/[locale]/...` (`ar` default, `en`).
Sidebar items are generated from the permission matrix. All list screens share: search, filters drawer,
column chooser, pagination, export (where allowed), empty state, skeleton loading.

## Public (no login)
| Route | Screen |
|---|---|
| `/` | Landing: hero, programs grid, branches, "Register interest" CTA, verify certificate link |
| `/programs`, `/programs/[slug]` | Program catalog & details (levels, duration, modes, branches) |
| `/register` | Registration request form (→ RegistrationRequest NEW) |
| `/verify` , `/verify/[code]` | Certificate verification |
| `/login`, `/forgot-password`, `/reset-password` | Auth (phone or email + password) |

## App shell (logged in)
- **Topbar**: academy logo, global search (scoped: students, groups, receipts), branch switcher (ALL-scope
  roles only: "All branches" / branch), language toggle AR/EN, notifications bell, user menu.
- **Sidebar** (collapsible, icons + labels; bottom tab bar on mobile for Student & Instructor with 4–5 items).

## Admin — `/app/admin/...`
Dashboard (system health: users by role, active sessions, last backup, recent audit events, storage used) •
Users (list, create, import, detail: role, branch, status, reset password) • Roles & permissions (read-only
matrix view generated from code + per-user branch/supervisor assignment) • Branches & rooms • Programs (full)
• Groups • Schedule • Payments • Certificates • Reports • Settings (tabs) • Audit log.

## Manager — `/app/manager/...`
**Dashboard**: KPI cards (Collected this month vs expected, Overdue amount & count, Active students, New
registrations, Occupancy %, Avg attendance %), Revenue trend chart (12 months, collected vs expected),
Branch comparison bar chart, Occupancy by group table (red < 50%), Instructor KPI leaderboard (top 5 / bottom
5 within peer), Pending approvals (certificates, big discounts).
Programs & levels • Groups (open group wizard: level → branch → mode → capacity → instructor → room/link →
pattern → start date → preview generated sessions with conflict check → create) • Schedule (master calendar) •
Students (view) • Payments (all, filters, overdue) • Certificates (approve) • Announcements • Reports • KPIs
(view) • Surveys (view) • Audit log (view).

## Head of Instructors — `/app/head/...`
**Dashboard**: Approvals counters (content, grade batches, final projects) with oldest waiting age; instructors
under supervision with this-cycle KPI & alerts (late grading, missed sessions, low attendance groups);
upcoming sessions today.
**Approvals inbox** (tabs: Content / Grades / Final projects): list → right-side preview panel (file viewer,
grade table with distribution chart, rubric scores) → Approve / Return with comment.
Instructors (list, profile: groups, schedule, KPI history, survey aggregates) • Groups (assign/change
instructor with conflict check) • Instructor schedules (multi-instructor week view) • Academic setup (session
plans, grade schemes, rubrics, final-project briefs, prerequisites) • Assessments review (read-only view of
assignments/exams) • Certificates (eligible list → nominate) • KPIs (definitions/versions, cycles, manual
review entry, publish) • Surveys (templates, rounds, results) • Reports (academic & instructor).

## Instructor — `/app/instructor/...` (mobile-first)
**Today** (home): today's sessions cards (time, group, branch·room or "Online" + Join button, status, "Take
attendance" primary button); "Needs your action": submissions to grade, returned grades, rejected content,
missing meeting links.
My schedule (week/month, .ics export) • My groups → Group detail tabs: Overview (students, attendance rate,
progress) · Sessions (list; per session: attendance, content, recording link, cancel/makeup request) ·
Content (by session plan, status chips, upload) · Assignments · Exams · Final projects · Gradebook (enter,
submit for approval) · Messages • Messages inbox • My KPIs (cycle selector, total score gauge, indicator
breakdown bars, trend line, survey aggregates) • Profile.

## Receptionist — `/app/reception/...` (own branch only, branch name shown in topbar, no switcher)
**Dashboard**: big buttons "New registration", "Record payment", "Find student"; Today's sessions in branch
(room, group, instructor, status); Overdue installments list; Due this week; Registration requests (NEW count);
Absence alerts; Certificates ready to print; Today's cash collected by method.
Registration requests (kanban by status + list) • New registration (wizard) • Students (list, file: Profile ·
Enrollments · Attendance (view) · Dues & payments · Receipts · Follow-up notes · Messages log — **no grades
tab**) • Groups (placement, waiting list) • Rooms calendar (book) • Payments (record, list, void w/ reason,
daily cash report) • Certificates (print, hand over) • Operational messages • Reports (operational).

## Student — `/app/student/...` (mobile-first, bottom tabs: Home · Schedule · Courses · Dues · More)
Home (next session hero card with countdown & Join/room, alerts: absence warning, overdue, pending
assignment, survey) • Schedule • Courses → Group → Sessions with content (viewed checkmarks, progress bar) •
Assignments & exams (to do / submitted / graded) • Exam player (timer, question navigator, autosave) •
Grades (approved only, weighted total, per component) • Final project (brief, rubric, submit, status timeline)
• Dues (plan, progress ring paid/remaining, installments timeline, receipts download) • Certificate • Surveys •
Messages (to own instructors) • Announcements • Profile (photo, contact, password, language).

## Shared screens
Notifications center • Profile & security (change password, active sessions) • 403/404/500 pages (branded) •
Print layouts: receipt (A5), certificate (A4 landscape), attendance sheet (A4), group roster.
