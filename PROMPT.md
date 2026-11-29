You are building ZOOMIX Academy LMS — a production-grade, multi-branch Learning Management + Training-Center
Management web system with 6 roles (Admin, Manager, Head of Instructors, Instructor, Receptionist, Student),
Arabic-first (RTL) with full English.

This folder is the complete specification. Before writing any code:
1. Read `CLAUDE.md` fully, then every file in `docs/` in numeric order (01 → 11).
2. Open `design/preview.html` in a browser and study it — it is the visual reference you must match
   (colors, typography, spacing, sidebar, cards, chips, tables, attendance screen, mobile layouts).
3. Summarize back to me in 15–20 bullet points: the roles and their scopes, the 4 segregation-of-duties
   rules, the end-to-end workflow, the stack you'll use, and the phase plan. List any contradictions or gaps
   you found and the decision you'll take for each (write them in DECISIONS.md).

Then start building, following `docs/10-implementation-plan.md` phase by phase:
- Start with Phase 0 (setup + design tokens + app shell + /dev/ui component page), then Phase 1.
- Create PROGRESS.md with a checklist for the current phase and keep it updated.
- Authorization and scope filtering are enforced on the server in one data-access layer; write the
  permission-matrix tests (every cell in docs/02) before building module screens.
- Every sensitive change is audited. Every string goes through i18n (ar + en). Only logical CSS properties.
- Every screen must work at 360px and 1440px, RTL and LTR.
- Keep the seed (docs/11) working so I can log in as each role and see realistic data.
- At the end of each phase: run typecheck, lint, unit and e2e tests, fix failures, update PROGRESS.md,
  and give me a short report (what's done, how to run it, demo logins, what's next). Then continue to the
  next phase unless I say stop.

Don't ask me questions about things the docs already answer. If something is truly ambiguous, pick the
simplest option consistent with the docs, log it in DECISIONS.md, and keep going.
