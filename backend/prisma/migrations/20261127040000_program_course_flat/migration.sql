-- Flatten the program plan: one placement row per program and course.
-- Placement ids are preserved so links from existing syllabi and audit history
-- still point at the same row.

CREATE TABLE "program_course" (
    "id" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "yearLevel" INTEGER[],
    "semester" TEXT NOT NULL,
    "courseDescription" TEXT,
    "prerequisites" TEXT,
    "corequisites" TEXT,

    CONSTRAINT "program_course_pkey" PRIMARY KEY ("id")
);

INSERT INTO "program_course" (
    "id", "programId", "courseId", "yearLevel", "semester",
    "courseDescription", "prerequisites", "corequisites"
)
SELECT cc."id", curr."programId", cc."courseId", cc."yearLevel", cc."semester",
       cc."courseDescription", cc."prerequisites", cc."corequisites"
FROM "curriculum_course" cc
JOIN "curriculum" curr ON curr."id" = cc."curriculumId";

CREATE UNIQUE INDEX "program_course_programId_courseId_key"
    ON "program_course"("programId", "courseId");
CREATE INDEX "program_course_courseId_idx" ON "program_course"("courseId");

ALTER TABLE "program_course"
    ADD CONSTRAINT "program_course_programId_fkey"
    FOREIGN KEY ("programId") REFERENCES "program"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "program_course"
    ADD CONSTRAINT "program_course_courseId_fkey"
    FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "_ProgramCourseInstructors" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,
    CONSTRAINT "_ProgramCourseInstructors_AB_pkey" PRIMARY KEY ("A","B")
);

INSERT INTO "_ProgramCourseInstructors" ("A", "B")
SELECT j."A", j."B"
FROM "_CurriculumCourseInstructors" j
JOIN "curriculum_course" cc ON cc."id" = j."A"
JOIN "program_course" pc ON pc."id" = cc."id"
ON CONFLICT DO NOTHING;

CREATE INDEX "_ProgramCourseInstructors_B_index" ON "_ProgramCourseInstructors"("B");
ALTER TABLE "_ProgramCourseInstructors"
    ADD CONSTRAINT "_ProgramCourseInstructors_A_fkey"
    FOREIGN KEY ("A") REFERENCES "program_course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_ProgramCourseInstructors"
    ADD CONSTRAINT "_ProgramCourseInstructors_B_fkey"
    FOREIGN KEY ("B") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Syllabi point at the program directly; their contents column is not touched.
ALTER TABLE "syllabus" ADD COLUMN "programId" TEXT;
UPDATE "syllabus" s
SET "programId" = curr."programId"
FROM "curriculum" curr
WHERE curr."id" = s."curriculumId";

DROP INDEX "syllabus_courseId_curriculumId_academicYear_active_key";
DROP INDEX "syllabus_courseId_curriculumId_academicYear_idx";
ALTER TABLE "syllabus" DROP CONSTRAINT "syllabus_curriculumId_fkey";
ALTER TABLE "syllabus" DROP COLUMN "curriculumId";

CREATE UNIQUE INDEX "syllabus_courseId_programId_academicYear_active_key"
    ON "syllabus"("courseId", "programId", "academicYear") WHERE "archived" IS DISTINCT FROM true;
CREATE INDEX "syllabus_courseId_programId_academicYear_idx"
    ON "syllabus"("courseId", "programId", "academicYear");
CREATE INDEX "syllabus_programId_idx" ON "syllabus"("programId");
ALTER TABLE "syllabus"
    ADD CONSTRAINT "syllabus_programId_fkey"
    FOREIGN KEY ("programId") REFERENCES "program"("id") ON DELETE SET NULL ON UPDATE CASCADE;

DROP INDEX "notification_curriculumId_idx";
ALTER TABLE "notification" DROP COLUMN "curriculumId";

DROP TABLE "_CurriculumCourseInstructors";
DROP TABLE "curriculum_course";
DROP TABLE "curriculum";
