-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('QUEUED', 'VALIDATED', 'RUNNING', 'DONE', 'FAILED', 'CANCELLED');

-- DropForeignKey
ALTER TABLE "Announcement" DROP CONSTRAINT "Announcement_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "Answer" DROP CONSTRAINT "Answer_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "Assignment" DROP CONSTRAINT "Assignment_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "Attendance" DROP CONSTRAINT "Attendance_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "AuditLog" DROP CONSTRAINT "AuditLog_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "AuthSession" DROP CONSTRAINT "AuthSession_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "Branch" DROP CONSTRAINT "Branch_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "BranchTravel" DROP CONSTRAINT "BranchTravel_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "Certificate" DROP CONSTRAINT "Certificate_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "CertificateSequence" DROP CONSTRAINT "CertificateSequence_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "ContentItem" DROP CONSTRAINT "ContentItem_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "ContentView" DROP CONSTRAINT "ContentView_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "EmailVerification" DROP CONSTRAINT "EmailVerification_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "Enrollment" DROP CONSTRAINT "Enrollment_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "Exam" DROP CONSTRAINT "Exam_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "ExamAttempt" DROP CONSTRAINT "ExamAttempt_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "FeatureFlag" DROP CONSTRAINT "FeatureFlag_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "FeePlan" DROP CONSTRAINT "FeePlan_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "FinalProjectBrief" DROP CONSTRAINT "FinalProjectBrief_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "FinalProjectEvaluation" DROP CONSTRAINT "FinalProjectEvaluation_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "FinalProjectSubmission" DROP CONSTRAINT "FinalProjectSubmission_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "FollowUpNote" DROP CONSTRAINT "FollowUpNote_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "GradeBatch" DROP CONSTRAINT "GradeBatch_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "GradeEntry" DROP CONSTRAINT "GradeEntry_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "Group" DROP CONSTRAINT "Group_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "IdempotencyKey" DROP CONSTRAINT "IdempotencyKey_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "Installment" DROP CONSTRAINT "Installment_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "InstructorBranch" DROP CONSTRAINT "InstructorBranch_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "InstructorProfile" DROP CONSTRAINT "InstructorProfile_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "KpiCycle" DROP CONSTRAINT "KpiCycle_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "KpiDefinitionVersion" DROP CONSTRAINT "KpiDefinitionVersion_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "KpiResult" DROP CONSTRAINT "KpiResult_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "Level" DROP CONSTRAINT "Level_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "LevelPrerequisite" DROP CONSTRAINT "LevelPrerequisite_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "Message" DROP CONSTRAINT "Message_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "MessageThread" DROP CONSTRAINT "MessageThread_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "Notification" DROP CONSTRAINT "Notification_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "OtpChallenge" DROP CONSTRAINT "OtpChallenge_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "OutboxEvent" DROP CONSTRAINT "OutboxEvent_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "PasswordResetToken" DROP CONSTRAINT "PasswordResetToken_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "PaymentAllocation" DROP CONSTRAINT "PaymentAllocation_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "PlacementTest" DROP CONSTRAINT "PlacementTest_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "Program" DROP CONSTRAINT "Program_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "Question" DROP CONSTRAINT "Question_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "Receipt" DROP CONSTRAINT "Receipt_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "ReceiptSequence" DROP CONSTRAINT "ReceiptSequence_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "RecoveryCode" DROP CONSTRAINT "RecoveryCode_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "RegistrationRequest" DROP CONSTRAINT "RegistrationRequest_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "Room" DROP CONSTRAINT "Room_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "RoomBooking" DROP CONSTRAINT "RoomBooking_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "Rubric" DROP CONSTRAINT "Rubric_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "RubricCriterion" DROP CONSTRAINT "RubricCriterion_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "Session" DROP CONSTRAINT "Session_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "SessionPlan" DROP CONSTRAINT "SessionPlan_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "Setting" DROP CONSTRAINT "Setting_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "StaffProfile" DROP CONSTRAINT "StaffProfile_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "StudentCodeSequence" DROP CONSTRAINT "StudentCodeSequence_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "StudentProfile" DROP CONSTRAINT "StudentProfile_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "Submission" DROP CONSTRAINT "Submission_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "SurveyResponse" DROP CONSTRAINT "SurveyResponse_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "SurveyRound" DROP CONSTRAINT "SurveyRound_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "SurveyTemplate" DROP CONSTRAINT "SurveyTemplate_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "ThreadParticipant" DROP CONSTRAINT "ThreadParticipant_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "User" DROP CONSTRAINT "User_academyId_tenant_fkey";

-- DropForeignKey
ALTER TABLE "WaitingListEntry" DROP CONSTRAINT "WaitingListEntry_academyId_tenant_fkey";

-- CreateTable
CREATE TABLE "BackgroundJob" (
    "id" TEXT NOT NULL,
    "academyId" TEXT NOT NULL DEFAULT current_setting('app.current_academy'::text, true),
    "type" TEXT NOT NULL,
    "status" "JobStatus" NOT NULL DEFAULT 'QUEUED',
    "progress" INTEGER NOT NULL DEFAULT 0,
    "input" JSONB,
    "result" JSONB,
    "error" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "BackgroundJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BackgroundJob_academyId_createdById_createdAt_idx" ON "BackgroundJob"("academyId", "createdById", "createdAt");

-- CreateIndex
CREATE INDEX "BackgroundJob_academyId_type_status_idx" ON "BackgroundJob"("academyId", "type", "status");

-- pg-boss queue schema owned by the app role (no CREATE on the database needed) — docs/14 §2
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zoomix_app') THEN
    EXECUTE 'CREATE SCHEMA IF NOT EXISTS pgboss AUTHORIZATION zoomix_app';
  ELSE
    EXECUTE 'CREATE SCHEMA IF NOT EXISTS pgboss';
  END IF;
END $$;

SELECT zmx_apply_tenancy();
