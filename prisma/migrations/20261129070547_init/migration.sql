-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'MANAGER', 'HEAD_INSTRUCTOR', 'INSTRUCTOR', 'RECEPTIONIST', 'STUDENT');

-- CreateEnum
CREATE TYPE "DeliveryMode" AS ENUM ('IN_PERSON', 'ONLINE', 'HYBRID');

-- CreateEnum
CREATE TYPE "AttendanceMode" AS ENUM ('IN_PERSON', 'ONLINE');

-- CreateEnum
CREATE TYPE "RoomType" AS ENUM ('CLASSROOM', 'LAB', 'STUDIO');

-- CreateEnum
CREATE TYPE "GroupStatus" AS ENUM ('PLANNED', 'OPEN', 'RUNNING', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "EnrollmentStatus" AS ENUM ('ACTIVE', 'TRANSFERRED', 'WITHDRAWN', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "WaitingStatus" AS ENUM ('WAITING', 'OFFERED', 'PLACED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('SCHEDULED', 'HELD', 'CANCELLED', 'MAKEUP');

-- CreateEnum
CREATE TYPE "BookingPurpose" AS ENUM ('SESSION', 'MAKEUP', 'EVENT', 'OTHER');

-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'ABSENT', 'LATE', 'EXCUSED');

-- CreateEnum
CREATE TYPE "RequestSource" AS ENUM ('PUBLIC_FORM', 'WALK_IN', 'PHONE');

-- CreateEnum
CREATE TYPE "RequestStatus" AS ENUM ('NEW', 'CONTACTED', 'PLACEMENT_SCHEDULED', 'ACCEPTED', 'ENROLLED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ContentType" AS ENUM ('FILE', 'SLIDES', 'VIDEO', 'LINK', 'RECORDING');

-- CreateEnum
CREATE TYPE "ContentStatus" AS ENUM ('DRAFT', 'PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ReleaseMode" AS ENUM ('ON_APPROVAL', 'ON_SESSION', 'AT_DATE');

-- CreateEnum
CREATE TYPE "AssessmentStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'CLOSED');

-- CreateEnum
CREATE TYPE "QuestionType" AS ENUM ('MCQ_SINGLE', 'MCQ_MULTI', 'TRUE_FALSE', 'SHORT', 'ESSAY');

-- CreateEnum
CREATE TYPE "AttemptStatus" AS ENUM ('IN_PROGRESS', 'SUBMITTED', 'GRADED');

-- CreateEnum
CREATE TYPE "FinalProjectStatus" AS ENUM ('NOT_SUBMITTED', 'SUBMITTED', 'EVALUATED', 'APPROVED', 'RETURNED');

-- CreateEnum
CREATE TYPE "HeadDecision" AS ENUM ('APPROVED', 'RETURNED');

-- CreateEnum
CREATE TYPE "GradeComponentType" AS ENUM ('ASSIGNMENTS', 'EXAMS', 'FINAL_PROJECT', 'ATTENDANCE', 'PARTICIPATION');

-- CreateEnum
CREATE TYPE "GradeSourceType" AS ENUM ('ASSIGNMENT', 'EXAM', 'FINAL_PROJECT', 'ATTENDANCE', 'MANUAL');

-- CreateEnum
CREATE TYPE "GradeStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'RETURNED');

-- CreateEnum
CREATE TYPE "DiscountType" AS ENUM ('NONE', 'PERCENT', 'FIXED');

-- CreateEnum
CREATE TYPE "DiscountStatus" AS ENUM ('NONE', 'PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "PlanType" AS ENUM ('FULL', 'INSTALLMENTS');

-- CreateEnum
CREATE TYPE "InstallmentStatus" AS ENUM ('PENDING', 'PARTIAL', 'PAID', 'OVERDUE', 'WAIVED');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'BANK_TRANSFER', 'WALLET', 'CARD_POS', 'OTHER');

-- CreateEnum
CREATE TYPE "CertificateStatus" AS ENUM ('ELIGIBLE', 'NOMINATED', 'APPROVED', 'REJECTED', 'ISSUED', 'HANDED_OVER', 'REVOKED');

-- CreateEnum
CREATE TYPE "ThreadType" AS ENUM ('DIRECT', 'GROUP');

-- CreateEnum
CREATE TYPE "KpiCycleType" AS ENUM ('MONTHLY', 'QUARTERLY', 'TERM');

-- CreateEnum
CREATE TYPE "KpiCycleStatus" AS ENUM ('OPEN', 'CALCULATED', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "AcademyStatus" AS ENUM ('ONBOARDING', 'ACTIVE', 'SUSPENDED', 'PENDING_DELETION', 'DELETED');

-- CreateEnum
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- CreateTable
CREATE TABLE "Setting" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "version" INTEGER NOT NULL DEFAULT 0,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Setting_pkey" PRIMARY KEY ("academyId","key")
);

-- CreateTable
CREATE TABLE "Branch" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "address" TEXT,
    "phone" TEXT,
    "mapUrl" TEXT,
    "isOnline" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Branch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BranchTravel" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "fromBranchId" TEXT NOT NULL,
    "toBranchId" TEXT NOT NULL,
    "minutes" INTEGER NOT NULL,

    CONSTRAINT "BranchTravel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Room" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameEn" TEXT,
    "capacity" INTEGER NOT NULL,
    "type" "RoomType" NOT NULL DEFAULT 'CLASSROOM',
    "equipment" TEXT[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Room_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "branchId" TEXT,
    "locale" TEXT NOT NULL DEFAULT 'ar',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "lastLoginAt" TIMESTAMP(3),
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT true,
    "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "supervisesAll" BOOLEAN NOT NULL DEFAULT false,
    "emailVerifiedAt" TIMESTAMP(3),
    "phoneVerifiedAt" TIMESTAMP(3),
    "totpSecretEnc" TEXT,
    "totpEnabledAt" TIMESTAMP(3),
    "totpLastStep" INTEGER,
    "passwordChangedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuthSession" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "absoluteExpiresAt" TIMESTAMP(3),
    "twoFactorPending" BOOLEAN NOT NULL DEFAULT false,
    "stepUpAt" TIMESTAMP(3),
    "impersonatorId" TEXT,
    "impersonationGrantId" TEXT,

    CONSTRAINT "AuthSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PasswordResetToken" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PasswordResetToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateLimitHit" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RateLimitHit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentProfile" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "studentCode" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "birthDate" TIMESTAMP(3),
    "gender" TEXT,
    "nationalIdEnc" TEXT,
    "nationalIdHash" TEXT,
    "guardianName" TEXT,
    "guardianPhone" TEXT,
    "source" TEXT,
    "notes" TEXT,
    "homeBranchId" TEXT NOT NULL,
    "photoUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InstructorProfile" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "specialties" TEXT[],
    "supervisorId" TEXT,
    "hourlyRate" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InstructorProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InstructorBranch" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "instructorProfileId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,

    CONSTRAINT "InstructorBranch_pkey" PRIMARY KEY ("instructorProfileId","branchId")
);

-- CreateTable
CREATE TABLE "StaffProfile" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "title" TEXT,

    CONSTRAINT "StaffProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Program" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "descriptionAr" TEXT,
    "descriptionEn" TEXT,
    "category" TEXT,
    "coverUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Program_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Level" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "durationWeeks" INTEGER NOT NULL,
    "sessionsCount" INTEGER NOT NULL,
    "defaultCapacity" INTEGER NOT NULL,
    "price" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'EGP',
    "minAttendancePercent" INTEGER NOT NULL DEFAULT 75,
    "minFinalGradePercent" INTEGER NOT NULL DEFAULT 60,
    "requiresFinalProject" BOOLEAN NOT NULL DEFAULT true,
    "absenceLimitPercent" INTEGER,
    "gradeScheme" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Level_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LevelPrerequisite" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "levelId" TEXT NOT NULL,
    "requiredLevelId" TEXT NOT NULL,
    "allowPlacementTestBypass" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "LevelPrerequisite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SessionPlan" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "levelId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "titleAr" TEXT NOT NULL,
    "titleEn" TEXT NOT NULL,
    "objectives" TEXT,
    "durationMinutes" INTEGER NOT NULL DEFAULT 120,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SessionPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Rubric" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passPercent" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Rubric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RubricCriterion" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "rubricId" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "description" TEXT,
    "maxScore" INTEGER NOT NULL,
    "weight" INTEGER NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "RubricCriterion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinalProjectBrief" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "levelId" TEXT NOT NULL,
    "titleAr" TEXT NOT NULL,
    "titleEn" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "attachments" JSONB NOT NULL DEFAULT '[]',
    "deadlineOffsetDays" INTEGER NOT NULL DEFAULT 14,
    "rubricId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinalProjectBrief_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RegistrationRequest" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "source" "RequestSource" NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "programId" TEXT NOT NULL,
    "levelId" TEXT,
    "preferredBranchId" TEXT,
    "preferredMode" "DeliveryMode",
    "preferredTime" TEXT,
    "status" "RequestStatus" NOT NULL DEFAULT 'NEW',
    "assignedToId" TEXT,
    "notes" JSONB NOT NULL DEFAULT '[]',
    "studentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RegistrationRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlacementTest" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "requestId" TEXT,
    "studentId" TEXT,
    "levelId" TEXT NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "score" INTEGER,
    "resultLevelId" TEXT,
    "passed" BOOLEAN,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlacementTest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Group" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "version" INTEGER NOT NULL DEFAULT 0,
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "levelId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "deliveryMode" "DeliveryMode" NOT NULL,
    "capacity" INTEGER NOT NULL,
    "instructorId" TEXT,
    "defaultRoomId" TEXT,
    "defaultMeetingUrl" TEXT,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "schedulePattern" JSONB NOT NULL,
    "status" "GroupStatus" NOT NULL DEFAULT 'PLANNED',
    "gradeSchemeSnapshot" JSONB NOT NULL,
    "finalProjectDeadline" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Group_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Enrollment" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attendanceMode" "AttendanceMode" NOT NULL DEFAULT 'IN_PERSON',
    "status" "EnrollmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "transferredToGroupId" TEXT,
    "absenceWarnedAt" TIMESTAMP(3),
    "absenceExceeded" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Enrollment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaitingListEntry" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "levelId" TEXT NOT NULL,
    "branchId" TEXT,
    "groupId" TEXT,
    "studentId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "status" "WaitingStatus" NOT NULL DEFAULT 'WAITING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WaitingListEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "sessionPlanId" TEXT,
    "index" INTEGER NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "roomId" TEXT,
    "meetingUrl" TEXT,
    "recordingUrl" TEXT,
    "status" "SessionStatus" NOT NULL DEFAULT 'SCHEDULED',
    "makeupOfSessionId" TEXT,
    "cancelReason" TEXT,
    "cancelledByInstructor" BOOLEAN NOT NULL DEFAULT false,
    "actualStartAt" TIMESTAMP(3),
    "instructorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoomBooking" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "purpose" "BookingPurpose" NOT NULL,
    "title" TEXT,
    "sessionId" TEXT,
    "bookedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RoomBooking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attendance" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "version" INTEGER NOT NULL DEFAULT 0,
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "status" "AttendanceStatus" NOT NULL,
    "mode" "AttendanceMode" NOT NULL DEFAULT 'IN_PERSON',
    "note" TEXT,
    "excuseReason" TEXT,
    "recordedById" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentItem" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "levelId" TEXT NOT NULL,
    "sessionPlanId" TEXT,
    "type" "ContentType" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "fileKey" TEXT,
    "url" TEXT,
    "sizeBytes" INTEGER,
    "mime" TEXT,
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
    "releaseMode" "ReleaseMode" NOT NULL DEFAULT 'ON_APPROVAL',
    "releaseAt" TIMESTAMP(3),
    "uploadedById" TEXT NOT NULL,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewComment" TEXT,
    "submittedAt" TIMESTAMP(3),
    "rejectedOnce" BOOLEAN NOT NULL DEFAULT false,
    "copiedFromId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContentItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentView" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "contentItemId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "firstViewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ContentView_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Assignment" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "sessionId" TEXT,
    "title" TEXT NOT NULL,
    "instructions" TEXT NOT NULL,
    "attachments" JSONB NOT NULL DEFAULT '[]',
    "dueAt" TIMESTAMP(3) NOT NULL,
    "maxScore" INTEGER NOT NULL,
    "allowLate" BOOLEAN NOT NULL DEFAULT true,
    "latePenaltyPercent" INTEGER NOT NULL DEFAULT 0,
    "status" "AssessmentStatus" NOT NULL DEFAULT 'DRAFT',
    "gradeComponentKey" TEXT NOT NULL DEFAULT 'assignments',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Assignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Submission" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "text" TEXT,
    "files" JSONB NOT NULL DEFAULT '[]',
    "link" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isLate" BOOLEAN NOT NULL DEFAULT false,
    "score" DOUBLE PRECISION,
    "feedback" TEXT,
    "gradedById" TEXT,
    "gradedAt" TIMESTAMP(3),

    CONSTRAINT "Submission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Exam" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "instructions" TEXT,
    "opensAt" TIMESTAMP(3) NOT NULL,
    "closesAt" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "shuffle" BOOLEAN NOT NULL DEFAULT true,
    "maxScore" INTEGER NOT NULL,
    "status" "AssessmentStatus" NOT NULL DEFAULT 'DRAFT',
    "gradeComponentKey" TEXT NOT NULL DEFAULT 'exams',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Exam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Question" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "type" "QuestionType" NOT NULL,
    "text" TEXT NOT NULL,
    "options" JSONB NOT NULL DEFAULT '[]',
    "correct" JSONB NOT NULL DEFAULT 'null',
    "points" INTEGER NOT NULL,
    "order" INTEGER NOT NULL,

    CONSTRAINT "Question_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExamAttempt" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "questionOrder" JSONB NOT NULL DEFAULT '[]',
    "autoScore" DOUBLE PRECISION,
    "manualScore" DOUBLE PRECISION,
    "totalScore" DOUBLE PRECISION,
    "status" "AttemptStatus" NOT NULL DEFAULT 'IN_PROGRESS',

    CONSTRAINT "ExamAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Answer" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "awardedPoints" DOUBLE PRECISION,
    "feedback" TEXT,

    CONSTRAINT "Answer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinalProjectSubmission" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "briefId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "files" JSONB NOT NULL DEFAULT '[]',
    "link" TEXT,
    "notes" TEXT,
    "submittedAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 0,
    "status" "FinalProjectStatus" NOT NULL DEFAULT 'NOT_SUBMITTED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinalProjectSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinalProjectEvaluation" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "evaluatorId" TEXT NOT NULL,
    "scores" JSONB NOT NULL,
    "totalPercent" DOUBLE PRECISION NOT NULL,
    "comments" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "headReviewerId" TEXT,
    "headDecision" "HeadDecision",
    "headComment" TEXT,
    "decidedAt" TIMESTAMP(3),
    "passed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "FinalProjectEvaluation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GradeBatch" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "componentKey" TEXT NOT NULL,
    "sourceType" "GradeSourceType" NOT NULL,
    "sourceId" TEXT,
    "title" TEXT NOT NULL,
    "submittedById" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "GradeStatus" NOT NULL DEFAULT 'SUBMITTED',
    "headComment" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "GradeBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GradeEntry" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "version" INTEGER NOT NULL DEFAULT 0,
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "componentKey" TEXT NOT NULL,
    "sourceType" "GradeSourceType" NOT NULL,
    "sourceId" TEXT,
    "scorePercent" DOUBLE PRECISION NOT NULL,
    "status" "GradeStatus" NOT NULL DEFAULT 'DRAFT',
    "batchId" TEXT,
    "enteredById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "amended" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GradeEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeePlan" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "version" INTEGER NOT NULL DEFAULT 0,
    "id" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "listPrice" INTEGER NOT NULL,
    "discountType" "DiscountType" NOT NULL DEFAULT 'NONE',
    "discountValue" INTEGER NOT NULL DEFAULT 0,
    "discountReason" TEXT,
    "discountStatus" "DiscountStatus" NOT NULL DEFAULT 'NONE',
    "discountApprovedById" TEXT,
    "netAmount" INTEGER NOT NULL,
    "planType" "PlanType" NOT NULL,
    "installmentsCount" INTEGER NOT NULL DEFAULT 1,
    "currency" TEXT NOT NULL DEFAULT 'EGP',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeePlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Installment" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "feePlanId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "amount" INTEGER NOT NULL,
    "paidAmount" INTEGER NOT NULL DEFAULT 0,
    "status" "InstallmentStatus" NOT NULL DEFAULT 'PENDING',
    "remindersSent" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "Installment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "feePlanId" TEXT NOT NULL,
    "installmentId" TEXT,
    "amount" INTEGER NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "reference" TEXT,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "recordedById" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "voidedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentAllocation" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "installmentId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,

    CONSTRAINT "PaymentAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReceiptSequence" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "branchId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "last" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ReceiptSequence_pkey" PRIMARY KEY ("academyId","branchId","year")
);

-- CreateTable
CREATE TABLE "Receipt" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "pdfKey" TEXT,

    CONSTRAINT "Receipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FollowUpNote" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "installmentId" TEXT,
    "note" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FollowUpNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Certificate" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "number" TEXT,
    "verificationCode" TEXT,
    "status" "CertificateStatus" NOT NULL DEFAULT 'ELIGIBLE',
    "nominatedById" TEXT,
    "nominatedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectReason" TEXT,
    "issuedAt" TIMESTAMP(3),
    "handedOverAt" TIMESTAMP(3),
    "handedOverToName" TEXT,
    "handedOverById" TEXT,
    "revokedAt" TIMESTAMP(3),
    "revokeReason" TEXT,
    "pdfKey" TEXT,
    "finalGradePercent" DOUBLE PRECISION,
    "attendancePercent" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Certificate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CertificateSequence" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "year" INTEGER NOT NULL,
    "last" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CertificateSequence_pkey" PRIMARY KEY ("academyId","year")
);

-- CreateTable
CREATE TABLE "StudentCodeSequence" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "year" INTEGER NOT NULL,
    "last" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "StudentCodeSequence_pkey" PRIMARY KEY ("academyId","year")
);

-- CreateTable
CREATE TABLE "Announcement" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "audience" JSONB NOT NULL,
    "publishAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Announcement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageThread" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "type" "ThreadType" NOT NULL,
    "groupId" TEXT,
    "studentsCanReply" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MessageThread_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ThreadParticipant" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "threadId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lastReadAt" TIMESTAMP(3),

    CONSTRAINT "ThreadParticipant_pkey" PRIMARY KEY ("threadId","userId")
);

-- CreateTable
CREATE TABLE "Message" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "attachments" JSONB NOT NULL DEFAULT '[]',
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "link" TEXT,
    "data" JSONB,
    "readAt" TIMESTAMP(3),
    "channelStatus" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KpiDefinitionVersion" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "createdById" TEXT NOT NULL,
    "cycleType" "KpiCycleType" NOT NULL,
    "indicators" JSONB NOT NULL,
    "activeFrom" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KpiDefinitionVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KpiCycle" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "definitionVersionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "status" "KpiCycleStatus" NOT NULL DEFAULT 'OPEN',
    "calculatedAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),

    CONSTRAINT "KpiCycle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KpiResult" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "instructorId" TEXT NOT NULL,
    "programId" TEXT,
    "levelId" TEXT,
    "indicatorScores" JSONB NOT NULL,
    "manualReviewScore" DOUBLE PRECISION,
    "manualReviewNotes" TEXT,
    "totalScore" DOUBLE PRECISION NOT NULL,
    "rankInPeer" INTEGER,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KpiResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SurveyTemplate" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "questions" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SurveyTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SurveyRound" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "opensAt" TIMESTAMP(3) NOT NULL,
    "closesAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SurveyRound_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SurveyResponse" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "roundId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "answers" JSONB NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SurveyResponse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "actorRole" "Role",
    "action" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "reason" TEXT,
    "ip" TEXT,
    "userAgent" TEXT,
    "requestId" TEXT,
    "impersonatorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Academy" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "customDomain" TEXT,
    "status" "AcademyStatus" NOT NULL DEFAULT 'ONBOARDING',
    "plan" TEXT NOT NULL DEFAULT 'standard',
    "maxStudents" INTEGER NOT NULL DEFAULT 2000,
    "maxBranches" INTEGER NOT NULL DEFAULT 5,
    "storageQuotaMb" INTEGER NOT NULL DEFAULT 20480,
    "suspendedReason" TEXT,
    "deletionScheduledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Academy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformUser" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "totpSecretEnc" TEXT,
    "totpEnabledAt" TIMESTAMP(3),
    "totpLastStep" INTEGER,
    "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformSession" (
    "id" TEXT NOT NULL,
    "platformUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "twoFactorPending" BOOLEAN NOT NULL DEFAULT true,
    "stepUpAt" TIMESTAMP(3),
    "ip" TEXT,
    "userAgent" TEXT,

    CONSTRAINT "PlatformSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformAuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "academyId" TEXT,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "reason" TEXT,
    "ip" TEXT,
    "requestId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImpersonationGrant" (
    "id" TEXT NOT NULL,
    "platformUserId" TEXT NOT NULL,
    "academyId" TEXT NOT NULL,
    "targetUserId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "ImpersonationGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaintenanceWindow" (
    "id" TEXT NOT NULL,
    "academyId" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "messageAr" TEXT NOT NULL,
    "messageEn" TEXT NOT NULL,
    "readOnly" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MaintenanceWindow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdempotencyKey" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "key" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "result" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdempotencyKey_pkey" PRIMARY KEY ("academyId","key")
);

-- CreateTable
CREATE TABLE "OutboxEvent" (
    "id" TEXT NOT NULL,
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OutboxEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecoveryCode" (
    "id" TEXT NOT NULL,
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "userId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecoveryCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OtpChallenge" (
    "id" TEXT NOT NULL,
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "phone" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "codeHmac" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OtpChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailVerification" (
    "id" TEXT NOT NULL,
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "userId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailVerification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeatureFlag" (
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeatureFlag_pkey" PRIMARY KEY ("academyId","key")
);

-- CreateIndex
CREATE INDEX "Branch_academyId_idx" ON "Branch"("academyId");

-- CreateIndex
CREATE UNIQUE INDEX "Branch_academyId_code_key" ON "Branch"("academyId", "code");

-- CreateIndex
CREATE INDEX "BranchTravel_academyId_idx" ON "BranchTravel"("academyId");

-- CreateIndex
CREATE UNIQUE INDEX "BranchTravel_fromBranchId_toBranchId_key" ON "BranchTravel"("fromBranchId", "toBranchId");

-- CreateIndex
CREATE INDEX "Room_academyId_branchId_isActive_idx" ON "Room"("academyId", "branchId", "isActive");

-- CreateIndex
CREATE INDEX "User_academyId_role_branchId_idx" ON "User"("academyId", "role", "branchId");

-- CreateIndex
CREATE UNIQUE INDEX "User_academyId_email_key" ON "User"("academyId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "User_academyId_phone_key" ON "User"("academyId", "phone");

-- CreateIndex
CREATE INDEX "AuthSession_academyId_userId_idx" ON "AuthSession"("academyId", "userId");

-- CreateIndex
CREATE INDEX "PasswordResetToken_academyId_idx" ON "PasswordResetToken"("academyId");

-- CreateIndex
CREATE INDEX "RateLimitHit_key_createdAt_idx" ON "RateLimitHit"("key", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "StudentProfile_userId_key" ON "StudentProfile"("userId");

-- CreateIndex
CREATE INDEX "StudentProfile_academyId_homeBranchId_idx" ON "StudentProfile"("academyId", "homeBranchId");

-- CreateIndex
CREATE UNIQUE INDEX "StudentProfile_academyId_nationalIdHash_key" ON "StudentProfile"("academyId", "nationalIdHash");

-- CreateIndex
CREATE UNIQUE INDEX "StudentProfile_academyId_studentCode_key" ON "StudentProfile"("academyId", "studentCode");

-- CreateIndex
CREATE UNIQUE INDEX "InstructorProfile_userId_key" ON "InstructorProfile"("userId");

-- CreateIndex
CREATE INDEX "InstructorProfile_academyId_idx" ON "InstructorProfile"("academyId");

-- CreateIndex
CREATE INDEX "InstructorBranch_academyId_idx" ON "InstructorBranch"("academyId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffProfile_userId_key" ON "StaffProfile"("userId");

-- CreateIndex
CREATE INDEX "StaffProfile_academyId_idx" ON "StaffProfile"("academyId");

-- CreateIndex
CREATE INDEX "Program_academyId_idx" ON "Program"("academyId");

-- CreateIndex
CREATE UNIQUE INDEX "Program_academyId_code_key" ON "Program"("academyId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Program_academyId_slug_key" ON "Program"("academyId", "slug");

-- CreateIndex
CREATE INDEX "Level_academyId_idx" ON "Level"("academyId");

-- CreateIndex
CREATE UNIQUE INDEX "Level_programId_order_key" ON "Level"("programId", "order");

-- CreateIndex
CREATE INDEX "LevelPrerequisite_academyId_idx" ON "LevelPrerequisite"("academyId");

-- CreateIndex
CREATE UNIQUE INDEX "LevelPrerequisite_levelId_requiredLevelId_key" ON "LevelPrerequisite"("levelId", "requiredLevelId");

-- CreateIndex
CREATE INDEX "SessionPlan_academyId_idx" ON "SessionPlan"("academyId");

-- CreateIndex
CREATE UNIQUE INDEX "SessionPlan_levelId_order_key" ON "SessionPlan"("levelId", "order");

-- CreateIndex
CREATE INDEX "Rubric_academyId_idx" ON "Rubric"("academyId");

-- CreateIndex
CREATE INDEX "RubricCriterion_academyId_idx" ON "RubricCriterion"("academyId");

-- CreateIndex
CREATE UNIQUE INDEX "FinalProjectBrief_levelId_key" ON "FinalProjectBrief"("levelId");

-- CreateIndex
CREATE INDEX "FinalProjectBrief_academyId_idx" ON "FinalProjectBrief"("academyId");

-- CreateIndex
CREATE INDEX "RegistrationRequest_academyId_preferredBranchId_status_idx" ON "RegistrationRequest"("academyId", "preferredBranchId", "status");

-- CreateIndex
CREATE INDEX "PlacementTest_academyId_idx" ON "PlacementTest"("academyId");

-- CreateIndex
CREATE INDEX "Group_academyId_branchId_status_idx" ON "Group"("academyId", "branchId", "status");

-- CreateIndex
CREATE INDEX "Group_academyId_instructorId_idx" ON "Group"("academyId", "instructorId");

-- CreateIndex
CREATE INDEX "Group_academyId_levelId_idx" ON "Group"("academyId", "levelId");

-- CreateIndex
CREATE UNIQUE INDEX "Group_academyId_code_key" ON "Group"("academyId", "code");

-- CreateIndex
CREATE INDEX "Enrollment_academyId_groupId_status_idx" ON "Enrollment"("academyId", "groupId", "status");

-- CreateIndex
CREATE INDEX "Enrollment_academyId_studentId_idx" ON "Enrollment"("academyId", "studentId");

-- CreateIndex
CREATE UNIQUE INDEX "Enrollment_studentId_groupId_key" ON "Enrollment"("studentId", "groupId");

-- CreateIndex
CREATE INDEX "WaitingListEntry_academyId_groupId_status_position_idx" ON "WaitingListEntry"("academyId", "groupId", "status", "position");

-- CreateIndex
CREATE INDEX "Session_academyId_groupId_date_idx" ON "Session"("academyId", "groupId", "date");

-- CreateIndex
CREATE INDEX "Session_academyId_instructorId_startAt_idx" ON "Session"("academyId", "instructorId", "startAt");

-- CreateIndex
CREATE INDEX "Session_academyId_roomId_startAt_idx" ON "Session"("academyId", "roomId", "startAt");

-- CreateIndex
CREATE INDEX "RoomBooking_academyId_roomId_startAt_idx" ON "RoomBooking"("academyId", "roomId", "startAt");

-- CreateIndex
CREATE INDEX "Attendance_academyId_enrollmentId_idx" ON "Attendance"("academyId", "enrollmentId");

-- CreateIndex
CREATE UNIQUE INDEX "Attendance_sessionId_enrollmentId_key" ON "Attendance"("sessionId", "enrollmentId");

-- CreateIndex
CREATE INDEX "ContentItem_academyId_groupId_status_idx" ON "ContentItem"("academyId", "groupId", "status");

-- CreateIndex
CREATE INDEX "ContentView_academyId_idx" ON "ContentView"("academyId");

-- CreateIndex
CREATE UNIQUE INDEX "ContentView_contentItemId_studentId_key" ON "ContentView"("contentItemId", "studentId");

-- CreateIndex
CREATE INDEX "Assignment_academyId_groupId_status_idx" ON "Assignment"("academyId", "groupId", "status");

-- CreateIndex
CREATE INDEX "Submission_academyId_idx" ON "Submission"("academyId");

-- CreateIndex
CREATE UNIQUE INDEX "Submission_assignmentId_studentId_key" ON "Submission"("assignmentId", "studentId");

-- CreateIndex
CREATE INDEX "Exam_academyId_idx" ON "Exam"("academyId");

-- CreateIndex
CREATE INDEX "Question_academyId_idx" ON "Question"("academyId");

-- CreateIndex
CREATE INDEX "ExamAttempt_academyId_examId_studentId_idx" ON "ExamAttempt"("academyId", "examId", "studentId");

-- CreateIndex
CREATE INDEX "Answer_academyId_idx" ON "Answer"("academyId");

-- CreateIndex
CREATE UNIQUE INDEX "Answer_attemptId_questionId_key" ON "Answer"("attemptId", "questionId");

-- CreateIndex
CREATE INDEX "FinalProjectSubmission_academyId_idx" ON "FinalProjectSubmission"("academyId");

-- CreateIndex
CREATE UNIQUE INDEX "FinalProjectSubmission_groupId_studentId_key" ON "FinalProjectSubmission"("groupId", "studentId");

-- CreateIndex
CREATE INDEX "FinalProjectEvaluation_academyId_idx" ON "FinalProjectEvaluation"("academyId");

-- CreateIndex
CREATE INDEX "GradeBatch_academyId_groupId_status_idx" ON "GradeBatch"("academyId", "groupId", "status");

-- CreateIndex
CREATE INDEX "GradeEntry_academyId_studentId_status_idx" ON "GradeEntry"("academyId", "studentId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "GradeEntry_groupId_studentId_sourceType_sourceId_key" ON "GradeEntry"("groupId", "studentId", "sourceType", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "FeePlan_enrollmentId_key" ON "FeePlan"("enrollmentId");

-- CreateIndex
CREATE INDEX "FeePlan_academyId_idx" ON "FeePlan"("academyId");

-- CreateIndex
CREATE INDEX "Installment_academyId_status_dueDate_idx" ON "Installment"("academyId", "status", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "Installment_feePlanId_number_key" ON "Installment"("feePlanId", "number");

-- CreateIndex
CREATE INDEX "Payment_academyId_branchId_paidAt_idx" ON "Payment"("academyId", "branchId", "paidAt");

-- CreateIndex
CREATE INDEX "Payment_academyId_recordedById_paidAt_idx" ON "Payment"("academyId", "recordedById", "paidAt");

-- CreateIndex
CREATE INDEX "PaymentAllocation_academyId_idx" ON "PaymentAllocation"("academyId");

-- CreateIndex
CREATE UNIQUE INDEX "Receipt_paymentId_key" ON "Receipt"("paymentId");

-- CreateIndex
CREATE INDEX "Receipt_academyId_idx" ON "Receipt"("academyId");

-- CreateIndex
CREATE UNIQUE INDEX "Receipt_academyId_number_key" ON "Receipt"("academyId", "number");

-- CreateIndex
CREATE INDEX "FollowUpNote_academyId_idx" ON "FollowUpNote"("academyId");

-- CreateIndex
CREATE UNIQUE INDEX "Certificate_enrollmentId_key" ON "Certificate"("enrollmentId");

-- CreateIndex
CREATE UNIQUE INDEX "Certificate_verificationCode_key" ON "Certificate"("verificationCode");

-- CreateIndex
CREATE INDEX "Certificate_academyId_idx" ON "Certificate"("academyId");

-- CreateIndex
CREATE UNIQUE INDEX "Certificate_academyId_number_key" ON "Certificate"("academyId", "number");

-- CreateIndex
CREATE INDEX "Announcement_academyId_idx" ON "Announcement"("academyId");

-- CreateIndex
CREATE INDEX "MessageThread_academyId_idx" ON "MessageThread"("academyId");

-- CreateIndex
CREATE INDEX "ThreadParticipant_academyId_userId_idx" ON "ThreadParticipant"("academyId", "userId");

-- CreateIndex
CREATE INDEX "Message_academyId_threadId_sentAt_idx" ON "Message"("academyId", "threadId", "sentAt");

-- CreateIndex
CREATE INDEX "Notification_academyId_userId_readAt_idx" ON "Notification"("academyId", "userId", "readAt");

-- CreateIndex
CREATE INDEX "KpiDefinitionVersion_academyId_idx" ON "KpiDefinitionVersion"("academyId");

-- CreateIndex
CREATE UNIQUE INDEX "KpiDefinitionVersion_academyId_version_key" ON "KpiDefinitionVersion"("academyId", "version");

-- CreateIndex
CREATE INDEX "KpiCycle_academyId_idx" ON "KpiCycle"("academyId");

-- CreateIndex
CREATE INDEX "KpiResult_academyId_idx" ON "KpiResult"("academyId");

-- CreateIndex
CREATE UNIQUE INDEX "KpiResult_cycleId_instructorId_levelId_key" ON "KpiResult"("cycleId", "instructorId", "levelId");

-- CreateIndex
CREATE INDEX "SurveyTemplate_academyId_idx" ON "SurveyTemplate"("academyId");

-- CreateIndex
CREATE INDEX "SurveyRound_academyId_idx" ON "SurveyRound"("academyId");

-- CreateIndex
CREATE INDEX "SurveyResponse_academyId_idx" ON "SurveyResponse"("academyId");

-- CreateIndex
CREATE UNIQUE INDEX "SurveyResponse_roundId_studentId_key" ON "SurveyResponse"("roundId", "studentId");

-- CreateIndex
CREATE INDEX "AuditLog_academyId_module_createdAt_idx" ON "AuditLog"("academyId", "module", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_academyId_entityType_entityId_idx" ON "AuditLog"("academyId", "entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_academyId_actorId_createdAt_idx" ON "AuditLog"("academyId", "actorId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Academy_slug_key" ON "Academy"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Academy_customDomain_key" ON "Academy"("customDomain");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformUser_email_key" ON "PlatformUser"("email");

-- CreateIndex
CREATE INDEX "PlatformSession_platformUserId_idx" ON "PlatformSession"("platformUserId");

-- CreateIndex
CREATE INDEX "PlatformAuditLog_academyId_createdAt_idx" ON "PlatformAuditLog"("academyId", "createdAt");

-- CreateIndex
CREATE INDEX "ImpersonationGrant_academyId_startedAt_idx" ON "ImpersonationGrant"("academyId", "startedAt");

-- CreateIndex
CREATE INDEX "IdempotencyKey_academyId_createdAt_idx" ON "IdempotencyKey"("academyId", "createdAt");

-- CreateIndex
CREATE INDEX "OutboxEvent_academyId_status_nextAttemptAt_idx" ON "OutboxEvent"("academyId", "status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "RecoveryCode_academyId_userId_idx" ON "RecoveryCode"("academyId", "userId");

-- CreateIndex
CREATE INDEX "OtpChallenge_academyId_phone_createdAt_idx" ON "OtpChallenge"("academyId", "phone", "createdAt");

-- CreateIndex
CREATE INDEX "EmailVerification_academyId_userId_idx" ON "EmailVerification"("academyId", "userId");

-- AddForeignKey
ALTER TABLE "BranchTravel" ADD CONSTRAINT "BranchTravel_fromBranchId_fkey" FOREIGN KEY ("fromBranchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BranchTravel" ADD CONSTRAINT "BranchTravel_toBranchId_fkey" FOREIGN KEY ("toBranchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Room" ADD CONSTRAINT "Room_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthSession" ADD CONSTRAINT "AuthSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentProfile" ADD CONSTRAINT "StudentProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentProfile" ADD CONSTRAINT "StudentProfile_homeBranchId_fkey" FOREIGN KEY ("homeBranchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InstructorProfile" ADD CONSTRAINT "InstructorProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InstructorProfile" ADD CONSTRAINT "InstructorProfile_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InstructorBranch" ADD CONSTRAINT "InstructorBranch_instructorProfileId_fkey" FOREIGN KEY ("instructorProfileId") REFERENCES "InstructorProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InstructorBranch" ADD CONSTRAINT "InstructorBranch_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffProfile" ADD CONSTRAINT "StaffProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Level" ADD CONSTRAINT "Level_programId_fkey" FOREIGN KEY ("programId") REFERENCES "Program"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LevelPrerequisite" ADD CONSTRAINT "LevelPrerequisite_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "Level"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LevelPrerequisite" ADD CONSTRAINT "LevelPrerequisite_requiredLevelId_fkey" FOREIGN KEY ("requiredLevelId") REFERENCES "Level"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SessionPlan" ADD CONSTRAINT "SessionPlan_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "Level"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RubricCriterion" ADD CONSTRAINT "RubricCriterion_rubricId_fkey" FOREIGN KEY ("rubricId") REFERENCES "Rubric"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinalProjectBrief" ADD CONSTRAINT "FinalProjectBrief_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "Level"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinalProjectBrief" ADD CONSTRAINT "FinalProjectBrief_rubricId_fkey" FOREIGN KEY ("rubricId") REFERENCES "Rubric"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RegistrationRequest" ADD CONSTRAINT "RegistrationRequest_programId_fkey" FOREIGN KEY ("programId") REFERENCES "Program"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RegistrationRequest" ADD CONSTRAINT "RegistrationRequest_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "Level"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RegistrationRequest" ADD CONSTRAINT "RegistrationRequest_preferredBranchId_fkey" FOREIGN KEY ("preferredBranchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RegistrationRequest" ADD CONSTRAINT "RegistrationRequest_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlacementTest" ADD CONSTRAINT "PlacementTest_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "RegistrationRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlacementTest" ADD CONSTRAINT "PlacementTest_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlacementTest" ADD CONSTRAINT "PlacementTest_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "Level"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlacementTest" ADD CONSTRAINT "PlacementTest_resultLevelId_fkey" FOREIGN KEY ("resultLevelId") REFERENCES "Level"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Group" ADD CONSTRAINT "Group_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "Level"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Group" ADD CONSTRAINT "Group_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Group" ADD CONSTRAINT "Group_instructorId_fkey" FOREIGN KEY ("instructorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Group" ADD CONSTRAINT "Group_defaultRoomId_fkey" FOREIGN KEY ("defaultRoomId") REFERENCES "Room"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_transferredToGroupId_fkey" FOREIGN KEY ("transferredToGroupId") REFERENCES "Group"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaitingListEntry" ADD CONSTRAINT "WaitingListEntry_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "Level"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaitingListEntry" ADD CONSTRAINT "WaitingListEntry_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaitingListEntry" ADD CONSTRAINT "WaitingListEntry_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaitingListEntry" ADD CONSTRAINT "WaitingListEntry_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_sessionPlanId_fkey" FOREIGN KEY ("sessionPlanId") REFERENCES "SessionPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_instructorId_fkey" FOREIGN KEY ("instructorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_makeupOfSessionId_fkey" FOREIGN KEY ("makeupOfSessionId") REFERENCES "Session"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoomBooking" ADD CONSTRAINT "RoomBooking_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoomBooking" ADD CONSTRAINT "RoomBooking_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "Enrollment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentItem" ADD CONSTRAINT "ContentItem_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentItem" ADD CONSTRAINT "ContentItem_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "Level"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentItem" ADD CONSTRAINT "ContentItem_sessionPlanId_fkey" FOREIGN KEY ("sessionPlanId") REFERENCES "SessionPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentView" ADD CONSTRAINT "ContentView_contentItemId_fkey" FOREIGN KEY ("contentItemId") REFERENCES "ContentItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentView" ADD CONSTRAINT "ContentView_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Exam" ADD CONSTRAINT "Exam_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamAttempt" ADD CONSTRAINT "ExamAttempt_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamAttempt" ADD CONSTRAINT "ExamAttempt_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Answer" ADD CONSTRAINT "Answer_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "ExamAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Answer" ADD CONSTRAINT "Answer_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinalProjectSubmission" ADD CONSTRAINT "FinalProjectSubmission_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinalProjectSubmission" ADD CONSTRAINT "FinalProjectSubmission_briefId_fkey" FOREIGN KEY ("briefId") REFERENCES "FinalProjectBrief"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinalProjectSubmission" ADD CONSTRAINT "FinalProjectSubmission_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinalProjectEvaluation" ADD CONSTRAINT "FinalProjectEvaluation_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "FinalProjectSubmission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeBatch" ADD CONSTRAINT "GradeBatch_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeEntry" ADD CONSTRAINT "GradeEntry_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeEntry" ADD CONSTRAINT "GradeEntry_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeEntry" ADD CONSTRAINT "GradeEntry_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "GradeBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeePlan" ADD CONSTRAINT "FeePlan_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "Enrollment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Installment" ADD CONSTRAINT "Installment_feePlanId_fkey" FOREIGN KEY ("feePlanId") REFERENCES "FeePlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_feePlanId_fkey" FOREIGN KEY ("feePlanId") REFERENCES "FeePlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_installmentId_fkey" FOREIGN KEY ("installmentId") REFERENCES "Installment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceiptSequence" ADD CONSTRAINT "ReceiptSequence_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUpNote" ADD CONSTRAINT "FollowUpNote_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUpNote" ADD CONSTRAINT "FollowUpNote_installmentId_fkey" FOREIGN KEY ("installmentId") REFERENCES "Installment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "Enrollment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageThread" ADD CONSTRAINT "MessageThread_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ThreadParticipant" ADD CONSTRAINT "ThreadParticipant_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "MessageThread"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "MessageThread"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiCycle" ADD CONSTRAINT "KpiCycle_definitionVersionId_fkey" FOREIGN KEY ("definitionVersionId") REFERENCES "KpiDefinitionVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiResult" ADD CONSTRAINT "KpiResult_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "KpiCycle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiResult" ADD CONSTRAINT "KpiResult_instructorId_fkey" FOREIGN KEY ("instructorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SurveyRound" ADD CONSTRAINT "SurveyRound_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "SurveyTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SurveyRound" ADD CONSTRAINT "SurveyRound_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SurveyResponse" ADD CONSTRAINT "SurveyResponse_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "SurveyRound"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SurveyResponse" ADD CONSTRAINT "SurveyResponse_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformSession" ADD CONSTRAINT "PlatformSession_platformUserId_fkey" FOREIGN KEY ("platformUserId") REFERENCES "PlatformUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;
