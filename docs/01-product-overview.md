# 01 — Product Overview & Scenario

## 1. What we are building
ZOOMIX Academy runs several branches and teaches programs in person, online and hybrid. Today the work is
split across spreadsheets, WhatsApp groups and paper receipts. The LMS replaces this with **one system**
where registration, schedules, rooms, attendance, content, assessments, final projects, grades,
payments, certificates, notifications, reports and instructor KPIs live together and feed each other.

Product name in UI: **ZOOMIX Academy** (Arabic: **أكاديمية زوميكس**). Product area name: "منصة زوميكس".

## 2. Goals
| Goal | Measured by |
|---|---|
| Reception registers a student, places them in a group and records first payment in **< 5 minutes** | timed flow in e2e test |
| Zero schedule conflicts (instructor / room / capacity / branch travel) | conflict engine blocks on entry |
| Instructor takes attendance for a session in **< 30 seconds** from their home screen | one-tap "Today's sessions" |
| Students see only approved content and approved grades | permission tests |
| Management sees revenue, overdue, occupancy, attendance and KPIs per branch or consolidated | dashboards + export |
| Every sensitive change is traceable | audit log |

## 3. Users (6 roles)
| Role | AR | Who | Main device | What they care about |
|---|---|---|---|---|
| Admin | مدير النظام | IT / owner | Desktop | Setup, users, permissions, settings, audit |
| Manager | المدير | Academy general manager | Desktop + mobile | Money, occupancy, performance, approvals |
| Head of Instructors | رئيس المدربين | Academic lead | Desktop | Content & grade approvals, instructor allocation, KPIs |
| Instructor | المدرب | Teacher | **Mobile** + laptop | Today's sessions, attendance, grading |
| Receptionist (Coordinator) | موظف الاستقبال / المنسق | Front desk per branch | Desktop | Intake, placement, room booking, payments, receipts |
| Student | الطالب | Learner (or parent on behalf) | **Mobile** | Schedule, content, assignments, grades, dues, certificate |

## 4. The main scenario (story to keep in mind)
> **Mariam** walks into the **Nasr City branch**. **Ahmed (Receptionist)** opens *New Registration*, creates
> her student file, chooses the program **"Graphic Design – Level 1"**, sees there's an **in-person evening
> group (G-GD1-NC-07)** with 3 seats left and a **hybrid group** with 8 seats. He places her in G-GD1-NC-07,
> picks an installment plan (3 installments with 10% early-bird discount), records the first installment in
> cash and prints a receipt. Mariam gets an SMS/WhatsApp/email with her login.
>
> On her phone Mariam sees her **schedule** (Sun & Tue 6–8 PM, Room 3), her **instructor (Eng. Karim)**,
> and **dues** (next installment on 1 Jan).
>
> **Karim (Instructor)** teaches groups in two branches. Before the first session he uploaded slides; the
> **Head of Instructors (Dr. Noha)** approved them and scheduled release at session start. At 6:05 PM Karim
> taps *Today → G-GD1-NC-07 → Attendance*, marks everyone in 20 seconds. The content opens for the group.
>
> Mariam misses two sessions; the system warns her and Ahmed that she's at 80% of the absence limit.
>
> Karim publishes an assignment, grades submissions, enters grades. Dr. Noha reviews and approves; only then
> Mariam sees her grade. At the end Mariam submits her **final project**; Karim scores it on the rubric; Dr.
> Noha approves.
>
> The system checks eligibility (attendance ≥ 75%, final grade ≥ 60, final project approved). Dr. Noha
> nominates, the **Manager (Mr. Hossam)** approves, Ahmed prints the certificate. Mariam downloads her copy;
> an employer verifies it at `/verify/ZMX-2027-000123`.
>
> Mariam fills an instructor survey. At the end of the review cycle, Karim's KPI score is calculated from
> system data; he sees his breakdown, Dr. Noha reviews it, Mr. Hossam sees branch comparisons.

## 5. Scope
**In scope (this build):** all 18 modules in `05-modules-spec.md`, 6 roles, multi-branch, 3 delivery
modes, AR/EN with RTL, responsive, PDF/Excel export, in-app + email notifications (SMS/WhatsApp behind an
adapter interface, implement a console/log driver), public certificate verification page.

**Out of scope (this phase):** online payment gateway, native mobile apps (but build as a PWA-ready web app),
built-in video conferencing, accounting/ERP integration.

## 6. Glossary (use these exact terms in code and UI)
| Code term | English UI | Arabic UI |
|---|---|---|
| Branch | Branch | الفرع |
| Room | Room | القاعة |
| Program | Program | البرنامج |
| Level | Level | المستوى |
| SessionPlan | Session (curriculum) | محاضرة (المنهج) |
| Group | Group | المجموعة |
| Session | Session | المحاضرة / الجلسة |
| DeliveryMode | In-person / Online / Hybrid | حضوري / أونلاين / مدمج |
| Enrollment | Enrollment | التسجيل في مجموعة |
| RegistrationRequest | Registration request | طلب التسجيل |
| PlacementTest | Placement test | اختبار تحديد المستوى |
| WaitingList | Waiting list | قائمة الانتظار |
| Attendance | Attendance | الحضور |
| Content | Learning content | المحتوى التعليمي |
| Assignment | Assignment | التكليف / الواجب |
| Exam | Exam / Quiz | الاختبار |
| FinalProject | Final project | المشروع النهائي |
| Rubric | Evaluation rubric | معايير التقييم |
| Gradebook | Gradebook | سجل الدرجات |
| FeePlan | Fee plan | خطة الرسوم |
| Installment | Installment | القسط |
| Receipt | Receipt | إيصال |
| Certificate | Certificate | الشهادة |
| KPI | KPI | مؤشر الأداء |
| Survey | Instructor survey | استبيان تقييم المدرب |
| AuditLog | Audit log | سجل التدقيق |
