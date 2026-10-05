ALTER TABLE "notification" ADD COLUMN IF NOT EXISTS "courseId" TEXT;
ALTER TABLE "notification" ADD COLUMN IF NOT EXISTS "curriculumId" TEXT;
CREATE INDEX IF NOT EXISTS "notification_courseId_idx" ON "notification"("courseId");
CREATE INDEX IF NOT EXISTS "notification_curriculumId_idx" ON "notification"("curriculumId");
