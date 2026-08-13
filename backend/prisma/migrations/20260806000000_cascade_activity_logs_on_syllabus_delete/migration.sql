-- AlterForeignKey
-- Cascade-delete activity logs when their syllabus is deleted. Previously the
-- FK used the default ON DELETE RESTRICT, so deleting any syllabus that had
-- activity logs (i.e. nearly all of them) failed with a foreign-key violation.
ALTER TABLE "activity_logs"
  DROP CONSTRAINT "activity_logs_syllabusId_fkey";

ALTER TABLE "activity_logs"
  ADD CONSTRAINT "activity_logs_syllabusId_fkey"
  FOREIGN KEY ("syllabusId")
  REFERENCES "syllabus" ("id")
  ON UPDATE CASCADE
  ON DELETE CASCADE;
