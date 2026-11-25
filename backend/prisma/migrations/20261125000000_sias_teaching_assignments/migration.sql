-- SIAS term-scoped teaching load. The curriculum roster remains the standing
-- assignment; these rows describe who SIAS reports teaching a course in one
-- academic period. All changes are additive.

CREATE TYPE "TeachingAssignmentSource" AS ENUM ('SIAS', 'MANUAL');

ALTER TABLE "user" ADD COLUMN "siasInstructorCode" TEXT;
CREATE UNIQUE INDEX "user_siasInstructorCode_key" ON "user"("siasInstructorCode");

ALTER TABLE "courses" ADD COLUMN "siasCourseCode" TEXT;

CREATE TABLE "teaching_assignment" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "instructorId" TEXT NOT NULL,
    "curriculumId" TEXT,
    "programId" TEXT,
    "yearLevel" INTEGER,
    "academicYear" TEXT NOT NULL,
    "semester" TEXT NOT NULL,
    "periodCode" TEXT,
    "source" "TeachingAssignmentSource" NOT NULL DEFAULT 'SIAS',
    "section" TEXT,
    "classCode" TEXT,
    "sectionKey" TEXT NOT NULL DEFAULT 'default',
    "schedule" JSONB,
    "syncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "teaching_assignment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "teaching_assignment_courseId_instructorId_academicYear_seme_key"
    ON "teaching_assignment"("courseId", "instructorId", "academicYear", "semester", "sectionKey");

CREATE INDEX "teaching_assignment_instructorId_academicYear_semester_idx"
    ON "teaching_assignment"("instructorId", "academicYear", "semester");

CREATE INDEX "teaching_assignment_courseId_academicYear_semester_idx"
    ON "teaching_assignment"("courseId", "academicYear", "semester");

CREATE INDEX "teaching_assignment_academicYear_semester_idx"
    ON "teaching_assignment"("academicYear", "semester");

ALTER TABLE "teaching_assignment"
    ADD CONSTRAINT "teaching_assignment_courseId_fkey"
    FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "teaching_assignment"
    ADD CONSTRAINT "teaching_assignment_instructorId_fkey"
    FOREIGN KEY ("instructorId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "teaching_assignment"
    ADD CONSTRAINT "teaching_assignment_curriculumId_fkey"
    FOREIGN KEY ("curriculumId") REFERENCES "curriculum"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "teaching_assignment"
    ADD CONSTRAINT "teaching_assignment_programId_fkey"
    FOREIGN KEY ("programId") REFERENCES "program"("id") ON DELETE SET NULL ON UPDATE CASCADE;
