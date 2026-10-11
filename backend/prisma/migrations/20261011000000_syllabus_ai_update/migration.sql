-- CreateTable
CREATE TABLE "syllabus_ai_update" (
    "id" TEXT NOT NULL,
    "syllabusId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "requestId" TEXT,
    "contractVersion" INTEGER NOT NULL DEFAULT 2,
    "status" TEXT NOT NULL DEFAULT 'PROPOSED',
    "promptVersion" TEXT,
    "model" TEXT,
    "baseUpdatedAt" TIMESTAMP(3) NOT NULL,
    "standardsRevision" TEXT,
    "templateHash" TEXT,
    "courseHash" TEXT,
    "contextHash" TEXT,
    "groups" JSONB NOT NULL,
    "appliedGroupIds" JSONB,
    "receipt" JSONB,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "syllabus_ai_update_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "syllabus_ai_update_requestId_key" ON "syllabus_ai_update"("requestId");

-- CreateIndex
CREATE INDEX "syllabus_ai_update_syllabusId_status_idx" ON "syllabus_ai_update"("syllabusId", "status");

-- CreateIndex
CREATE INDEX "syllabus_ai_update_expiresAt_idx" ON "syllabus_ai_update"("expiresAt");

-- CreateIndex
CREATE INDEX "syllabus_ai_update_actorId_idx" ON "syllabus_ai_update"("actorId");

-- AddForeignKey
ALTER TABLE "syllabus_ai_update" ADD CONSTRAINT "syllabus_ai_update_syllabusId_fkey" FOREIGN KEY ("syllabusId") REFERENCES "syllabus"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "syllabus_ai_update" ADD CONSTRAINT "syllabus_ai_update_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
