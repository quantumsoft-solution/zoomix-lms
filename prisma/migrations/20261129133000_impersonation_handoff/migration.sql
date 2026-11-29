-- Support-session handoff (docs/15 §5): single-use entry code, end notification flag. Platform table (no RLS).
ALTER TABLE "ImpersonationGrant" ADD COLUMN "handoffHash" TEXT, ADD COLUMN "handoffUsedAt" TIMESTAMP(3), ADD COLUMN "endNotified" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "ImpersonationGrant_handoffHash_key" ON "ImpersonationGrant"("handoffHash");
