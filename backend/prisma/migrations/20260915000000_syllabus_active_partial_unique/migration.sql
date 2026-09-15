-- DropIndex
DROP INDEX "syllabus_courseId_curriculumId_academicYear_key";

-- CreateIndex
CREATE INDEX "syllabus_courseId_curriculumId_academicYear_idx" ON "syllabus"("courseId", "curriculumId", "academicYear");

-- Partial unique: one active syllabus per course/curriculum/year; archived rows are exempt.
CREATE UNIQUE INDEX "syllabus_courseId_curriculumId_academicYear_active_key" ON "syllabus"("courseId", "curriculumId", "academicYear") WHERE "archived" IS DISTINCT FROM true;
