# 11 — Seed Data (demo)

`pnpm db:seed` must create a realistic, bilingual demo. Password for all demo users: `Zoomix@2026`
(force-change disabled for demo users only, flag `isDemo`).

## Accounts (login with email)
| Role | Name (AR / EN) | Email | Branch |
|---|---|---|---|
| Admin | زياد مصطفى / Ziad Mostafa | admin@zoomix.academy | — |
| Manager | حسام عادل / Hossam Adel | manager@zoomix.academy | — |
| Head of Instructors | د. نهى سمير / Dr. Noha Samir | head@zoomix.academy | — |
| Instructor | م. كريم فؤاد / Eng. Karim Fouad | karim@zoomix.academy | teaches NC + HE |
| Instructor | سارة حلمي / Sara Helmy | sara@zoomix.academy | NC |
| Instructor | عمر خالد / Omar Khaled | omar@zoomix.academy | HE + online |
| Receptionist | أحمد جمال / Ahmed Gamal | reception.nc@zoomix.academy | Nasr City |
| Receptionist | منة الله طارق / Menna Tarek | reception.he@zoomix.academy | Heliopolis |
| Student | مريم حسن / Mariam Hassan | mariam@student.zoomix.academy | Nasr City |

## Structure
- Branches: **Nasr City (NC)**, **Heliopolis (HE)**, **Online Campus (ON)**; travel NC↔HE = 40 min.
- Rooms: NC: Room 1 (20), Room 2 (16), Lab A (12), Studio (10); HE: Room 1 (18), Room 2 (14), Lab B (12).
- Programs: Graphic Design (GD, 3 levels), UI/UX Design (UX, 2 levels), Front-End Development (FE, 3
  levels), Digital Marketing (DM, 2 levels), English for Business (EN, 4 levels). Each level 12 sessions, price
  3,500–6,000 EGP, grade scheme: Assignments 30, Exams 20, Final project 40, Attendance 10.
- Groups: ~12 groups across branches & modes (in-person, online, hybrid), statuses mixed (2 COMPLETED with
  certificates, 7 RUNNING, 3 OPEN); one group full with waiting list of 3.
- ~120 students with Egyptian names (AR + transliterated EN), phones `01xxxxxxxxx`.
- Past sessions with attendance (realistic ~85% avg; 4 students near absence limit, 1 over).
- Content items in all states (draft, pending, approved, rejected, scheduled).
- Assignments & exams with submissions (some graded draft, some submitted for approval, some approved).
- Final projects: submitted / evaluated / approved samples.
- Payments: mix of full and installment plans; ~15 overdue installments; some discounts with reasons; one voided receipt.
- Certificates: 10 issued (2 handed over), 4 nominated waiting Manager, 6 eligible not nominated.
- KPI definition v1 (default weights), one PUBLISHED quarterly cycle and current OPEN cycle; survey responses.
- Announcements, notifications, message threads, registration requests in every status, audit entries.

Mariam (student) story must match `01-product-overview.md` scenario: enrolled in **G-GD1-NC-07** (in-person,
Sun & Tue 18:00–20:00, Room 2, Eng. Karim), 2 absences (warning shown), next installment due soon, one pending
assignment, one approved grade.
