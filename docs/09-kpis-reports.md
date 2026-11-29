# 09 — Instructor KPIs & Reports

## 1. KPI model
Head of Instructors owns definitions: chooses indicators from the catalog, sets weights (sum = 100), cycle
type. Each save creates a new `KpiDefinitionVersion`; closed cycles keep their version (history is stable).
Instructors: view own results with breakdown only. Manager/Admin: view. Nobody but Head edits.

**Peer comparison**: normalization & ranks are computed **within the same program + level** (peer group),
so a harder course isn't compared with an easier one. Results stored per cycle → trend history.

## 2. Indicator catalog (defaults from proposal)
All raw values computed for the instructor's sessions/groups whose sessions fall inside the cycle window.
Each indicator normalized to 0–100 then multiplied by weight.

| key | Indicator | Formula (raw) | Normalized | Default weight |
|---|---|---|---|---|
| `punctuality` | Session delivery & punctuality | sessions HELD with `actualStartAt ≤ startAt + 10min` ÷ sessions SCHEDULED (excluding academy-cancelled; instructor-cancelled count as not held) | raw × 100 | 15% |
| `attendance` | Student attendance rate | avg attendance rate across instructor's groups | raw × 100 | 10% |
| `results` | Student results | 0.5 × pass rate + 0.5 × (avg final grade %/100), approved grades only | raw × 100 | 15% |
| `finalProject` | Final project completion | students with APPROVED & passed final project ÷ students enrolled at level end | raw × 100 | 15% |
| `gradingTurnaround` | Grading turnaround | avg hours from submission (or due date if earlier) to grade submitted | `100` if ≤ target (default 72h), linear down to `0` at 3× target | 10% |
| `feedback` | Student feedback | avg survey rating (1–5) | (avg−1)/4 × 100; requires ≥ 3 responses else indicator excluded and weights re-scaled | 20% |
| `content` | Content quality & timeliness | 0.5 × approval rate (approved first time ÷ submitted) + 0.5 × on-time rate (submitted ≥ 24h before linked session) | raw × 100 | 10% |
| `headReview` | Head of Instructors' review | manual structured score 0–100 (observation form: preparation, delivery, engagement, classroom management, each 0–25) | as entered | 5% |

Missing data rule: if an indicator has no data in the cycle, exclude it and re-scale remaining weights;
show "N/A" with tooltip. Total = Σ(normalized × weight)/Σ(weights used).
Each indicator result stores `raw`, `normalized`, `weight`, and **drill-down source IDs** (traceability).

Bands: ≥ 85 Excellent (success) · 70–84 Good (primary) · 55–69 Needs improvement (warning) · < 55 At risk (danger).

## 3. Reports (all: filters, scope, table + chart, export PDF & Excel)
| Report | Roles | Content |
|---|---|---|
| Attendance | Admin, Manager, Head (supervised), Instructor (own groups), Receptionist (own branch), Student (own) | rate per group/student/session, trend, students over absence limit |
| Academic performance | Admin, Manager, Head, Instructor (own) | grade distribution, pass rate, avg per component, by program/level/group |
| Revenue | Admin, Manager | collected vs expected by month/branch/program, by method, discounts given |
| Overdue | Admin, Manager, Receptionist (own branch) | aging buckets (0–30, 31–60, 60+), per student with contact |
| Daily cash | Manager, Receptionist (own) | per receptionist/day/method; printable |
| Group occupancy | Admin, Manager, Receptionist (own branch) | capacity vs enrolled, waiting list, room utilization % |
| Branch comparison | Admin, Manager | students, revenue, occupancy, attendance, avg KPI per branch |
| Instructor KPIs | Admin, Manager, Head; Instructor (own) | per cycle, per peer group, trend |
| Registrations funnel | Admin, Manager, Receptionist (own) | requests by status & source, conversion rate |
| Certificates | Admin, Manager, Head | eligible, nominated, issued, handed over |
| Student progress | Student (own), staff per scope | attendance, content progress, grades, dues |

## 4. Dashboards — see role dashboards in `06-screens-sitemap.md`. Each KPI card links to its report pre-filtered.
