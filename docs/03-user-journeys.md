# 03 — User Journeys & Scenarios

Each journey below becomes a Playwright e2e test (`e2e/journeys/*.spec.ts`).

## A. End-to-end operating chain (the governing workflow)
1. **Registration** — Receptionist creates the student file and registers them in a program at a branch.
   Fee plan created at the same time.
2. **Placement** — Student placed in a group within capacity and delivery mode; linked to group schedule,
   instructor and room or meeting link. If full → waiting list.
3. **Scheduling** — Schedule appears to student and instructor; conflicts (instructor, room, time,
   capacity, branch travel) are blocked.
4. **Session** — Instructor records attendance; content & assignments tied to the session open for the group.
5. **Assessment** — Instructor grades and submits; Head approves.
6. **Follow-up** — Notifications for absence limit and upcoming/overdue installments; indicators reach Manager.
7. **Final project** — Student submits → Instructor evaluates → Head approves.
8. **Completion** — Eligibility met → Head nominates → Manager approves → certificate issued with
   verification number → Receptionist prints/hands over, student downloads.

## B. Per-role journeys

### Receptionist (Ahmed, Nasr City)
- **J-R1 Walk-in registration**: Dashboard → "New registration" (wizard, 4 steps):
  1. Student file: name AR/EN, phone (unique), email, national ID optional, birth date, guardian (if < 18),
     source (walk-in/Facebook/referral…), photo optional. Duplicate check by phone/email live.
  2. Program & branch: pick program → level; if level has prerequisites, show check / allow placement test.
  3. Group: list of open groups for this level in own branch + online groups, with mode, days/time,
     instructor, seats left, start date. Pick one or "Add to waiting list".
  4. Fees: plan (full / installments N), discount (type + value + reason, required), installment dates
     auto-generated, editable. Option: record first payment now → method (cash/bank transfer/wallet/other),
     reference, → receipt preview → Print/PDF.
  Done screen: summary + "Send login to student" + "Print receipt" + "Register another".
- **J-R2 Online registration request**: Student submitted a request from public site → appears in
  "Requests" inbox with status `NEW`. Receptionist contacts, optionally schedules placement test, then
  converts to registration (same wizard pre-filled). Statuses: NEW → CONTACTED → PLACEMENT_SCHEDULED →
  ACCEPTED → ENROLLED / REJECTED / CANCELLED.
- **J-R3 Record installment**: Search student (name/phone/ID) → Dues tab → "Record payment" → amount
  (≤ remaining), method, date, reference → receipt auto-numbered `RCP-{branchCode}-{yyyy}-{seq}`.
- **J-R4 Overdue follow-up**: Dashboard "Overdue" widget → list with days overdue, phone (click to call /
  WhatsApp link), "Log follow-up note".
- **J-R5 Room booking**: Rooms calendar (own branch) → drag/select slot → book for group session/makeup/event;
  conflict engine validates.
- **J-R6 Manual attendance**: Session → set status for a student with mandatory reason (audited).
- **J-R7 Certificate hand-over**: "Ready to print" list → print → mark `HANDED_OVER` with date and who received.

### Instructor (Karim)
- **J-I1 Today**: Home shows today's sessions across branches (time, group, branch/room or "Online" with Join
  button), countdown, and pending tasks (submissions to grade, grades returned by Head, content rejected).
- **J-I2 Take attendance**: Tap session → student list with big toggles (Present default / Absent / Late /
  Excused + note) → "Mark all present" → Save. Online students get the same screen; badge "online".
  Session status becomes `HELD`; content/assignments linked to this SessionPlan with release "on session"
  open now.
- **J-I3 Upload content**: Group/Course → Session plan → Add content (file/slides/video link/link/recording)
  → set release (immediately on approval / at session start / at date) → Submit for approval.
- **J-I4 Assignment**: Create (title, instructions, attachments, due date, max score, late policy) → students
  submit → grade inline with feedback → when done "Submit grades for approval".
- **J-I5 Exam**: Build quiz (MCQ single/multi, true/false, short answer, essay), time limit, attempts, window
  → auto-grading for objective; manual queue for written → submit for approval.
- **J-I6 Final project evaluation**: Submissions list → open → rubric scoring per criterion + comments →
  submit to Head.
- **J-I7 Makeup / cancel**: Request cancellation or makeup session (choose slot; conflict check) → affected
  students notified.
- **J-I8 My KPIs**: See score per cycle with breakdown and trend; survey aggregates.

### Head of Instructors (Dr. Noha)
- **J-H1 Approvals inbox** (single screen, tabs): Content • Grades • Final projects • with counts; open item →
  preview → Approve / Reject or Return with comment (required). Bulk approve for grades of a group.
- **J-H2 Assign instructor**: Group → Assign/Change instructor → conflict engine checks across branches incl.
  travel buffer → save (audited, instructor & students notified).
- **J-H3 Define KPIs**: KPI settings → indicators (from catalog), weights (must sum 100%), review cycle
  (monthly/quarterly/per-term) → save as new version (old cycles keep their version).
- **J-H4 Review cycle**: Close cycle → system calculates → Head enters manual review score (0–100) per
  instructor with notes → publish → instructors see own results.
- **J-H5 Nominate for certificate**: "Eligible students" list (auto) → nominate selected → goes to Manager.
- **J-H6 Surveys**: Create survey template & schedule (e.g., at mid and end of level) → see results.

### Manager (Hossam)
- **J-M1 Dashboard**: Revenue (collected vs expected) this month, overdue total, active students, occupancy %,
  attendance %, branch comparison, top/bottom instructor KPIs; branch filter (All / each).
- **J-M2 Programs & groups**: Create program/level/pricing; open group (branch, mode, capacity, room, schedule
  pattern, start date, instructor) → sessions auto-generated.
- **J-M3 Approve certificates**: nominated list → approve/reject → issued with verification number.
- **J-M4 Reports**: pick report → filters → view → export PDF/Excel.
- **J-M5 Announcements**: academy-wide or per branch/program/group/role.

### Admin
- **J-A1 Setup**: academy settings (name, logo, colors, timezone, currency, languages, absence limit default,
  eligibility defaults, receipt footer, travel buffer), branches & rooms, users (create, deactivate,
  reset password, bulk import from Excel with validation report), roles.
- **J-A2 Audit**: filter by user/module/entity/date → view before/after diff → export.
- **J-A3 Backups**: view last backup status (from job) — informational.

### Student (Mariam) — mobile first
- **J-S1 Home**: next session card (time, room or Join link, countdown), dues card (next installment, overdue
  warning), attendance %, pending assignments, latest announcements.
- **J-S2 Schedule**: week/list view; session states (scheduled, cancelled, makeup).
- **J-S3 Course**: levels → sessions → content (only approved & released); mark as viewed (progress).
- **J-S4 Assignments & exams**: submit file/text before deadline; take exam with timer; see result only after approval.
- **J-S5 Grades**: approved grades by item + weighted total.
- **J-S6 Final project**: read brief & rubric, submit (files + link + notes), see status & approved result.
- **J-S7 Dues**: plan, paid, remaining, receipts (download PDF).
- **J-S8 Certificate**: download PDF with QR → verify link.
- **J-S9 Survey**: fill pending instructor survey.
- **J-S10 Messages**: message own instructor; receive announcements.
- **J-S11 Public**: browse programs and submit registration request (public site, no login).

## C. Notification triggers
| Event | To | Channels |
|---|---|---|
| Account created | Student/staff | email + SMS/WhatsApp adapter |
| Session reminder (default 2h before) | Students, instructor | in-app, email/push |
| Session cancelled / makeup scheduled / room changed | Affected students, instructor, receptionist | in-app + SMS adapter |
| Absence reached warning threshold (default 75% of limit) | Student, receptionist | in-app + SMS |
| Absence limit exceeded | Student, receptionist, head | in-app |
| Installment due in 3 days / overdue | Student, receptionist | in-app + SMS |
| Content/grades/final project submitted for approval | Head | in-app |
| Content/grades returned or rejected | Instructor | in-app |
| Grades approved / content released | Students | in-app |
| Assignment deadline in 24h | Students who haven't submitted | in-app |
| Certificate nominated / approved / ready | Manager / Student & receptionist | in-app + email |
| Survey open | Students | in-app |
| KPI results published | Instructor | in-app |
