# 04 — Data Model

PostgreSQL + Prisma. **Multi-tenant (docs/15):** every tenant-owned table below has
`academyId String NOT NULL` (FK → Academy, first column of every index, covered by an RLS policy); composite
unique keys include `academyId` (e.g. `User(academyId, phone)`, `Branch(academyId, code)`,
`Receipt(academyId, number)`, `ReceiptSequence(academyId, branchId, year)`, `Setting(academyId, key)`).
All tables have `id (cuid)`, `createdAt`, `updatedAt`; soft-delete via `deletedAt` on
master data (users, programs, groups, rooms). Money = `Int` minor units + `currency` (default `EGP`).
Bilingual names = `nameAr`, `nameEn`.

## 0. Platform (not tenant-owned, no RLS)
- **Academy**: slug (unique, subdomain), nameAr/En, customDomain? (unique), status (ONBOARDING|ACTIVE|SUSPENDED|
  PENDING_DELETION|DELETED), plan, maxStudents, maxBranches, storageQuotaMb, deletionScheduledAt?, suspendedReason?.
- **PlatformUser** (PLATFORM_ADMIN): email, passwordHash, nameAr/En, totpSecretEnc, isActive; **PlatformSession**.
- **PlatformAuditLog**: actorId, action, academyId?, before, after, reason, ip, createdAt (append-only).
- **ImpersonationGrant**: platformUserId, academyId, targetUserId, reason, startedAt, expiresAt, endedAt.

## 0.1 Tenant-owned infrastructure
- **IdempotencyKey**: academyId, key, scope, resultJson, createdAt (unique academyId+key; TTL 24h).
- **OutboxEvent**: academyId, type, payload, status, attempts, nextAttemptAt (relayed by a job after commit).
- **UserTotp / RecoveryCode / OtpChallenge / EmailVerification**: academyId, userId, hashed/encrypted secrets (docs/12 §2).
- Concurrency: `version Int` on GradeEntry, Attendance, Setting, FeePlan, Group (docs/14 §1).

## 1. Organization
- **Setting** (key/value JSON, **per academy**, PK academyId+key): name, logo, brandColors, timezone, currency, defaultLocale,
  absenceLimitPercent (default 25), absenceWarningRatio (0.75), sessionReminderMinutes (120),
  travelBufferMinutes (45), certificate defaults, receipt footer, surveys.anonymous, passwordPolicy,
  sessionTimeoutMinutes (30).
- **Branch**: code (e.g. `NC`), nameAr/En, address, phone, mapUrl, isActive.
- **BranchTravel** (optional): fromBranchId, toBranchId, minutes — overrides default travel buffer.
- **Room**: branchId, name, capacity, type (classroom/lab/studio), equipment[], isActive.

## 2. Users
- **User**: email (unique, nullable for students w/o email), phone (unique), passwordHash, role, branchId
  (required for RECEPTIONIST; home branch for others optional), locale, isActive, lastLoginAt,
  mustChangePassword, failedLoginCount, lockedUntil.
- **StudentProfile**: userId, studentCode `ZMX-S-{yyyy}-{seq}`, nameAr, nameEn, birthDate, gender, nationalId?,
  guardianName?, guardianPhone?, source, notes, homeBranchId, photoUrl.
- **InstructorProfile**: userId, nameAr/En, specialties[], supervisorId (→ User HEAD_INSTRUCTOR), branches[]
  (branches they can teach in), hourlyRate? (hidden from non-admin/manager).
- **StaffProfile** (manager/head/receptionist/admin): userId, nameAr/En, title.

## 3. Academic structure
- **Program**: code, nameAr/En, description, category, coverUrl, isActive.
- **Level**: programId, order, nameAr/En, durationWeeks, sessionsCount, defaultCapacity, price (minor units),
  **eligibility**: minAttendancePercent (75), minFinalGradePercent (60), requiresFinalProject (true).
- **LevelPrerequisite**: levelId, requiredLevelId, allowPlacementTestBypass (bool).
- **SessionPlan**: levelId, order, titleAr/En, objectives, durationMinutes.
- **GradeScheme** (per Level, copied to Group on creation, editable per group before first grade):
  components[] `{ key, nameAr, nameEn, type: ASSIGNMENTS|EXAMS|FINAL_PROJECT|ATTENDANCE|PARTICIPATION, weight }`
  — weights sum to 100.
- **FinalProjectBrief**: levelId, titleAr/En, description, attachments, deadlineOffsetDays (from group end) or
  per group override, rubricId.
- **Rubric**: name; **RubricCriterion**: rubricId, nameAr/En, description, maxScore, weight.

## 4. Admissions
- **RegistrationRequest**: source (PUBLIC_FORM|WALK_IN|PHONE), name, phone, email, programId, levelId?,
  preferredBranchId, preferredMode, preferredTime, status (NEW|CONTACTED|PLACEMENT_SCHEDULED|ACCEPTED|ENROLLED|
  REJECTED|CANCELLED), assignedToId (receptionist), notes[], studentId? (when converted).
- **PlacementTest**: requestId|studentId, levelId, scheduledAt, score, resultLevelId, notes.

## 5. Groups & schedule
- **Group**: code `G-{programCode}{levelOrder}-{branchCode}-{seq}`, levelId, branchId (for online: the owning
  branch), deliveryMode (IN_PERSON|ONLINE|HYBRID), capacity, instructorId, defaultRoomId?, defaultMeetingUrl?,
  startDate, endDate, schedulePattern `[{weekday, startTime, endTime}]`, status
  (PLANNED|OPEN|RUNNING|COMPLETED|CANCELLED), gradeSchemeSnapshot JSON.
- **Enrollment**: studentId, groupId, enrolledAt, attendanceMode (IN_PERSON|ONLINE — relevant for hybrid),
  status (ACTIVE|TRANSFERRED|WITHDRAWN|COMPLETED|FAILED), transferredToGroupId?.
- **WaitingListEntry**: levelId, branchId?, groupId?, studentId, position, status (WAITING|OFFERED|PLACED|EXPIRED).
- **Session**: groupId, sessionPlanId?, index, date, startAt, endAt (UTC), roomId?, meetingUrl?, recordingUrl?,
  status (SCHEDULED|HELD|CANCELLED|MAKEUP), makeupOfSessionId?, cancelReason?, actualStartAt?
  (set when attendance first saved — used for punctuality KPI), instructorId (copied, allows substitute).
- **RoomBooking**: roomId, startAt, endAt, purpose (SESSION|MAKEUP|EVENT|OTHER), sessionId?, bookedById.

## 6. Attendance
- **Attendance**: sessionId, enrollmentId, status (PRESENT|ABSENT|LATE|EXCUSED), mode (IN_PERSON|ONLINE),
  note, excuseReason?, recordedById, recordedAt. Unique (sessionId, enrollmentId).
- Late counts as present for rate; Excused excluded from denominator (configurable setting
  `attendance.excusedCountsAsPresent`, default false = excluded).

## 7. Content
- **ContentItem**: groupId (content belongs to a **group**; instructor has a "copy to my other groups of
  the same level" action, copies keep the approval if unchanged), levelId, sessionPlanId?,
  type (FILE|SLIDES|VIDEO|LINK|RECORDING), title, description, fileKey?, url?, sizeBytes, mime,
  status (DRAFT|PENDING|APPROVED|REJECTED), releaseMode (ON_APPROVAL|ON_SESSION|AT_DATE), releaseAt?,
  uploadedById, reviewedById?, reviewedAt?, reviewComment?, submittedAt.
- **ContentView**: contentItemId, studentId, firstViewedAt, completed bool.

## 8. Assessment
- **Assignment**: groupId, sessionId?, title, instructions, attachments[], dueAt, maxScore, allowLate,
  latePenaltyPercent, status (DRAFT|PUBLISHED|CLOSED), gradeComponentKey.
- **Submission**: assignmentId, studentId, text?, files[], link?, submittedAt, isLate, score?, feedback?,
  gradedById?, gradedAt?.
- **Exam**: groupId, title, instructions, opensAt, closesAt, durationMinutes, attempts, shuffle, maxScore,
  status (DRAFT|PUBLISHED|CLOSED), gradeComponentKey.
- **Question**: examId, type (MCQ_SINGLE|MCQ_MULTI|TRUE_FALSE|SHORT|ESSAY), text, options JSON, correct JSON,
  points, order.
- **ExamAttempt**: examId, studentId, startedAt, submittedAt, autoScore, manualScore, totalScore, status
  (IN_PROGRESS|SUBMITTED|GRADED).
- **Answer**: attemptId, questionId, value JSON, awardedPoints?, feedback?.
- **FinalProjectSubmission**: groupId, briefId, studentId, files[], link, notes, submittedAt, version,
  status (NOT_SUBMITTED|SUBMITTED|EVALUATED|APPROVED|RETURNED).
- **FinalProjectEvaluation**: submissionId, evaluatorId, scores JSON `{criterionId: score}`, totalPercent,
  comments, submittedAt, headReviewerId?, headDecision (APPROVED|RETURNED), headComment, decidedAt, passed bool.

## 9. Grades
- **GradeEntry**: groupId, studentId, componentKey, sourceType (ASSIGNMENT|EXAM|FINAL_PROJECT|ATTENDANCE|MANUAL),
  sourceId?, scorePercent, status (DRAFT|SUBMITTED|APPROVED|RETURNED), enteredById, approvedById?, approvedAt,
  amended bool.
- **GradeBatch**: groupId, componentKey|sourceId, submittedById, submittedAt, status, headComment — the unit
  the Head approves (approve a whole assignment's grades at once).
- Final weighted grade computed (view/service), not stored except on completion snapshot.

## 10. Finance
- **FeePlan**: enrollmentId, listPrice, discountType (NONE|PERCENT|FIXED), discountValue, discountReason,
  discountApprovedById?, netAmount, planType (FULL|INSTALLMENTS), currency.
- **Installment**: feePlanId, number, dueDate, amount, paidAmount, status (PENDING|PARTIAL|PAID|OVERDUE|WAIVED).
- **Payment**: feePlanId, installmentId?, amount, method (CASH|BANK_TRANSFER|WALLET|CARD_POS|OTHER),
  reference?, paidAt, recordedById, branchId, receiptId, voidedAt?, voidReason? (void instead of delete; audited).
- **Receipt**: number `RCP-{branchCode}-{yyyy}-{seq}` (sequence per branch per year, gapless), paymentId,
  issuedAt, pdfKey.
- **FollowUpNote**: studentId, installmentId?, note, createdById.

## 11. Certificates
- **Certificate**: enrollmentId, number `ZMX-{yyyy}-{6 digits}`, verificationCode (random 10 chars),
  status (ELIGIBLE|NOMINATED|APPROVED|REJECTED|ISSUED|HANDED_OVER|REVOKED), nominatedById/At,
  approvedById/At, issuedAt, handedOverAt, handedOverToName, pdfKey, finalGradePercent, attendancePercent.

## 12. Communication
- **Announcement**: authorId, title, body, audience JSON `{roles?, branchIds?, programIds?, groupIds?}`,
  publishAt, pinned.
- **MessageThread** (1-to-1 student↔instructor, or group thread): type (DIRECT|GROUP), groupId?;
  **ThreadParticipant**; **Message**: threadId, senderId, body, attachments, sentAt, readBy[].
- **Notification**: userId, type, title, body, link, readAt, channelStatus JSON.

## 13. KPIs & surveys
- **KpiDefinitionVersion**: version, createdById, cycleType (MONTHLY|QUARTERLY|TERM), indicators JSON
  `[{key, weight, params}]` (weights sum 100), activeFrom.
- **KpiCycle**: definitionVersionId, startDate, endDate, status (OPEN|CALCULATED|PUBLISHED).
- **KpiResult**: cycleId, instructorId, programId?, levelId?, indicatorScores JSON `{key: {raw, normalized, weight}}`,
  manualReviewScore?, manualReviewNotes?, totalScore, rankInPeer?, publishedAt.
- **SurveyTemplate**: title, questions JSON (rating 1–5, text), isActive.
- **SurveyRound**: templateId, groupId, opensAt, closesAt.
- **SurveyResponse**: roundId, studentId (stored but hidden when anonymous), answers JSON, submittedAt.
  Unique (roundId, studentId).

## 14. Audit
- **AuditLog**: academyId, actorId, actorRole, impersonatorId?, action, module, entityType, entityId, before JSON,
  after JSON, reason?, ip, userAgent, requestId, createdAt. Append-only (no update/delete from app; DB role without UPDATE/DELETE on table if possible).

## 15. State machines (implement as pure functions with tests)
- Content: DRAFT → PENDING → (APPROVED | REJECTED → DRAFT)
- GradeBatch/GradeEntry: DRAFT → SUBMITTED → (APPROVED | RETURNED → DRAFT)
- FinalProjectSubmission: NOT_SUBMITTED → SUBMITTED → EVALUATED → (APPROVED | RETURNED → SUBMITTED)
- Certificate: ELIGIBLE → NOMINATED → (APPROVED → ISSUED → HANDED_OVER | REJECTED); ISSUED → REVOKED (admin)
- Session: SCHEDULED → (HELD | CANCELLED); MAKEUP is a new Session linked to the cancelled one
- Group: PLANNED → OPEN → RUNNING → COMPLETED (or CANCELLED)
- Installment status recomputed from payments + dueDate (daily job marks OVERDUE)
- RegistrationRequest: as in journeys J-R2
