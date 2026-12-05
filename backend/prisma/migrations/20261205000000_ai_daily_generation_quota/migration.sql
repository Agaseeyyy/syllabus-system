-- AI daily generation quota + per-job token usage.
-- Additive only: one new column on ai_config and two new tables with their
-- indexes and foreign keys. No existing rows or columns are changed.

-- AlterTable
ALTER TABLE "ai_config" ADD COLUMN "dailyGenerationLimit" INTEGER NOT NULL DEFAULT 15;

-- CreateTable
CREATE TABLE "ai_generation_quota" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dayKey" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_generation_quota_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_generation_usage" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "syllabusId" TEXT,
    "requestId" TEXT,
    "jobId" TEXT,
    "feature" TEXT NOT NULL DEFAULT 'syllabus_generation',
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "totalTokens" INTEGER NOT NULL DEFAULT 0,
    "modelCalls" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "ai_generation_usage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_generation_quota_dayKey_idx" ON "ai_generation_quota"("dayKey");

-- CreateIndex
CREATE UNIQUE INDEX "ai_generation_quota_userId_dayKey_key" ON "ai_generation_quota"("userId", "dayKey");

-- CreateIndex
CREATE UNIQUE INDEX "ai_generation_usage_jobId_key" ON "ai_generation_usage"("jobId");

-- CreateIndex
CREATE INDEX "ai_generation_usage_userId_startedAt_idx" ON "ai_generation_usage"("userId", "startedAt");

-- CreateIndex
CREATE INDEX "ai_generation_usage_status_startedAt_idx" ON "ai_generation_usage"("status", "startedAt");

-- CreateIndex
CREATE INDEX "ai_generation_usage_feature_startedAt_idx" ON "ai_generation_usage"("feature", "startedAt");

-- AddForeignKey
ALTER TABLE "ai_generation_quota" ADD CONSTRAINT "ai_generation_quota_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_generation_usage" ADD CONSTRAINT "ai_generation_usage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
