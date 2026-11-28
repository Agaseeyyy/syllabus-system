-- Course-load history. One row per placement captured from a full SIAS sync,
-- with the program, course, and instructor names frozen at capture time.
CREATE TABLE "course_load_snapshot" (
    "id" TEXT NOT NULL,
    "periodCode" TEXT NOT NULL,
    "academicYear" TEXT NOT NULL,
    "semester" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "programName" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "courseCode" TEXT NOT NULL,
    "courseTitle" TEXT NOT NULL,
    "yearLevel" INTEGER[],
    "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "course_load_snapshot_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "course_load_snapshot_instructor" (
    "id" TEXT NOT NULL,
    "snapshotId" TEXT NOT NULL,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "siasCode" TEXT,

    CONSTRAINT "course_load_snapshot_instructor_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "course_load_snapshot_periodCode_programId_courseId_key"
    ON "course_load_snapshot"("periodCode", "programId", "courseId");

CREATE INDEX "course_load_snapshot_academicYear_semester_idx"
    ON "course_load_snapshot"("academicYear", "semester");

CREATE INDEX "course_load_snapshot_programId_idx"
    ON "course_load_snapshot"("programId");

CREATE INDEX "course_load_snapshot_courseId_idx"
    ON "course_load_snapshot"("courseId");

CREATE INDEX "course_load_snapshot_instructor_snapshotId_idx"
    ON "course_load_snapshot_instructor"("snapshotId");

CREATE INDEX "course_load_snapshot_instructor_name_idx"
    ON "course_load_snapshot_instructor"("name");

ALTER TABLE "course_load_snapshot_instructor"
    ADD CONSTRAINT "course_load_snapshot_instructor_snapshotId_fkey"
    FOREIGN KEY ("snapshotId") REFERENCES "course_load_snapshot"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
