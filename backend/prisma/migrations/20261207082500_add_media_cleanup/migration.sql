-- CreateEnum
CREATE TYPE "CleanupStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'FAILED_PERMANENTLY', 'ASSET_NOT_FOUND');

-- CreateTable
CREATE TABLE "MediaCleanup" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "mediaId" UUID NOT NULL,
    "publicId" TEXT NOT NULL,
    "status" "CleanupStatus" NOT NULL DEFAULT 'PENDING',
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "leaseUntil" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "nextRetryAt" TIMESTAMPTZ,

    CONSTRAINT "MediaCleanup_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MediaCleanup_mediaId_key" ON "MediaCleanup"("mediaId");

-- CreateIndex
CREATE INDEX "MediaCleanup_status_idx" ON "MediaCleanup"("status");

-- CreateIndex
CREATE INDEX "MediaCleanup_nextRetryAt_idx" ON "MediaCleanup"("nextRetryAt");

-- CreateIndex
CREATE INDEX "MediaCleanup_leaseUntil_idx" ON "MediaCleanup"("leaseUntil");