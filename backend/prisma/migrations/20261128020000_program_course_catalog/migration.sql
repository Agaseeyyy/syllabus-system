-- Program catalog membership: "this course belongs to this program" survives
-- the placement deletion a full sync performs when SIAS stops offering it.
CREATE TABLE "program_course_catalog" (
    "id" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "program_course_catalog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "program_course_catalog_programId_courseId_key" ON "program_course_catalog"("programId", "courseId");
CREATE INDEX "program_course_catalog_courseId_idx" ON "program_course_catalog"("courseId");

ALTER TABLE "program_course_catalog" ADD CONSTRAINT "program_course_catalog_programId_fkey" FOREIGN KEY ("programId") REFERENCES "program"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "program_course_catalog" ADD CONSTRAINT "program_course_catalog_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Existing placements are the only record of membership, so seed from them.
INSERT INTO "program_course_catalog" ("id", "programId", "courseId", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, "programId", "courseId", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "program_course"
ON CONFLICT ("programId", "courseId") DO NOTHING;
