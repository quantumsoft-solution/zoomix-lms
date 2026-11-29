# 05 — Modules: Business Rules & Acceptance Criteria

Each module lists **rules** (must be enforced server-side) and **AC** (acceptance criteria → tests).

## M1. Users & roles
Rules: unique phone & email; password policy (min 10 chars, letters+numbers, not in common list); lockout after
5 failed logins for 15 min; session idle timeout (setting, default 30 min); force password change on first
login; deactivate instead of delete. Receptionist can create **student** users only, in own branch.
Bulk import (Admin): upload `.xlsx` with template download; validate all rows first, show per-row errors,
import only if user confirms; supports students and instructors.
AC: receptionist POST user with role≠STUDENT → 403; import of 200 rows with 3 bad rows shows 3 errors and
imports 0 until confirmed; role change is audited.

## M2. Branches & rooms
Rules: room capacity > 0; deactivating a room with future bookings requires reassignment.
AC: branch filter appears on every list/report for ALL-scope roles; receptionist sees only own branch rooms.

## M3. Programs & courses
Structure Program → Level → SessionPlan. Level holds price, capacity default, eligibility rules, grade
scheme, final-project brief, prerequisites. Head edits academic parts (session plans, rubric, brief, grade
scheme, prerequisites); Manager/Admin edit commercial parts (price, active).
AC: weights must total 100 (validation); cannot delete a level that has groups (deactivate).

## M4. Registration & admissions
Rules: duplicate detection (phone, email, nationalId) with "open existing file" option; prerequisite check —
if student lacks completed prerequisite level, require placement test pass or Manager override (audited);
fee plan created in the same transaction as enrollment.
AC: wizard completes registration + enrollment + fee plan + optional first payment + receipt atomically;
public request form has rate limit + captcha-friendly honeypot.

## M5. Groups (batches)
Rules: capacity enforced (for HYBRID: total capacity, and in-person seats ≤ room capacity); creating a group
from a pattern generates all Sessions (sessionsCount from Level) skipping academy holidays (Setting
`holidays[]`); waiting list FIFO — when a seat frees, first entry becomes OFFERED (notify receptionist).
Transfer student between groups keeps attendance/grades history on the old enrollment and moves fee plan.
AC: placing student #capacity+1 → blocked with "add to waiting list" CTA.

## M6. Schedules, rooms & online sessions
Conflict engine (`src/server/schedule/conflicts.ts`, pure + tested) on any create/update of Session,
RoomBooking, group instructor assignment:
1. Instructor overlap (any branch).
2. Instructor **travel**: consecutive sessions in different branches need gap ≥ BranchTravel minutes or default
   travelBufferMinutes. Online sessions need no travel, but an in-person session right after an online one is fine.
3. Room double booking.
4. Room capacity < in-person enrolled count.
5. Student overlap (student enrolled in two groups with overlapping sessions) → warning (not block).
Returns list of `{type, severity: BLOCK|WARN, message, conflictingId}`. UI shows them inline before saving.
Online/hybrid sessions must have a meetingUrl before start (warn 24h before if missing).
Calendars: instructor (all branches), student (enrolled groups), room (per branch, day/week), branch master.
Export `.ics` for instructor & student.
AC: all 5 conflict types have unit tests incl. edge (back-to-back same branch = OK, back-to-back different
branch < buffer = BLOCK).

## M7. Attendance
Rules: instructor can record from 15 min before start until 48h after end (setting); after that, only Admin
(audited, reason) or Receptionist manual entry (reason). Any change after first save → audit. Rates:
`present+late / (total - excused)`. Absence limit = Level setting or academy default (% of sessions).
Warning at absenceWarningRatio of limit; exceeded → flag on enrollment (affects certificate eligibility).
AC: one-screen marking with "mark all present"; works offline-tolerant (optimistic UI, retry).

## M8. Learning content
Rules: allowed types & max size (setting, default 200MB, video should be link); files stored in S3-compatible
storage with **signed URLs (5 min)**, never public; students see content only if APPROVED, released, and they
have an ACTIVE enrollment in that group. Progress = viewed items / released items.
AC: student request for unapproved content file → 404; release ON_SESSION opens when session status HELD or at startAt.

## M9. Assignments & exams
Rules: submissions after due → `isLate` (reject if !allowLate). Exams: server-side timer (attempt expires at
startedAt+duration, auto-submit), shuffle per attempt, correct answers never sent to client before grades are
approved. Objective auto-grade; SHORT can have accepted answers list (case/diacritics-insensitive for Arabic);
ESSAY manual. Grades flow into GradeEntry as DRAFT; instructor "Submit for approval" creates GradeBatch.
AC: student cannot see score until GradeBatch APPROVED.

## M10. Final projects
Rules: one brief per level (group may override deadline); student can resubmit until evaluated; versioned
uploads; instructor scores per rubric criterion → total %; pass threshold = Level.minFinalGradePercent or
rubric pass mark; Head approves/returns. Approved result writes GradeEntry (FINAL_PROJECT component) APPROVED.
AC: certificate eligibility false until final project APPROVED & passed.

## M11. Grades
Gradebook per group: rows students, columns components/items, weighted total; color states (draft, submitted,
approved, returned). Weights from group grade scheme. Export Excel. Admin edit after approval = audited, reason.
AC: weighted total matches formula in tests; student sees only APPROVED.

## M12. Payments & installments
Rules: payment ≤ remaining; allocation oldest installment first unless an installment is chosen; partial
payments allowed; void (not delete) with reason, audited, receipt marked VOID; discounts require reason, and
discounts above setting `discount.maxWithoutApprovalPercent` (default 15%) need Manager approval (pending
state). Receipt PDF bilingual with logo, branch, number, student, amount in words (AR), method, cashier.
Daily job: mark OVERDUE, send reminders (3 days before, on due date, 3 days after).
Cash-drawer report: per receptionist per day totals by method.
AC: receipt numbering is gapless per branch-year under concurrency (DB sequence/lock test).

## M13. Certificates
Eligibility (computed nightly and on demand): attendance% ≥ min, final weighted grade ≥ min, final project
APPROVED & passed, enrollment ACTIVE/COMPLETED. (Optional setting `certificate.requireNoDues`, default false.)
Flow: Head nominates → Manager approves → system issues number + verification code + PDF (bilingual, QR code to
`/verify/{code}`) → Receptionist prints & marks handed over; student downloads.
Public `/verify/[code]`: shows name, program, level, issue date, status (valid/revoked) — nothing else.
AC: verify page rate-limited; revoked certificate shows "revoked".

## M14. Communication & notifications
Announcements with audience targeting per matrix. Direct messages student↔own instructor; group thread
instructor→group (students can reply if enabled). Notification center (bell, unread count), preferences
per channel. Channel adapters: `InAppChannel`, `EmailChannel` (SMTP/Resend), `SmsChannel`/`WhatsAppChannel`
interface with `ConsoleDriver` default. Jobs queue (pg-boss) for sending and reminders.

## M15. Reports & dashboards
See `09-kpis-reports.md`. Each role's dashboard in `06-screens-sitemap.md`. Every report: filters (branch,
program, level, group, instructor, date range), table + chart, export PDF & Excel, scope-filtered.

## M16. Instructor KPIs — see `09-kpis-reports.md`.

## M17. Instructor surveys
Head creates templates (rating 1–5 questions + optional comment) and rounds per group (auto-create at
mid/end of level option). Student fills once per round. Instructor sees aggregates when ≥ 3 responses.
Feeds KPI "Student feedback".

## M18. Settings & audit log
Settings screens grouped: General, Branding, Academic defaults, Attendance, Finance, Notifications, Security,
Holidays. Audit viewer with filters, JSON diff view, export. Manager: view log only.
Backups: document `pg_dump` daily job + restore runbook in `ops/BACKUP.md` (infra-level).
