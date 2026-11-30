-- Phase 6: PDPL consent capture + anonymization marker (additive, backward-compatible).
ALTER TABLE "RegistrationRequest" ADD COLUMN "consentAt" TIMESTAMP(3), ADD COLUMN "consentVersion" TEXT;
ALTER TABLE "StudentProfile" ADD COLUMN "consentAt" TIMESTAMP(3), ADD COLUMN "consentBy" TEXT, ADD COLUMN "consentVersion" TEXT, ADD COLUMN "anonymizedAt" TIMESTAMP(3);
SELECT zmx_apply_tenancy();
