-- AlterTable: yearLevel was Int, now Int[]
ALTER TABLE "CurriculumCourse"
  ALTER COLUMN "yearLevel" TYPE INTEGER[]
  USING ARRAY["yearLevel"]::INTEGER[];

-- CreateTable: implicit many-to-many join between CurriculumCourse and user
CREATE TABLE IF NOT EXISTS "_CurriculumCourseInstructors" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "_CurriculumCourseInstructors_AB_unique"
  ON "_CurriculumCourseInstructors"("A", "B");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "_CurriculumCourseInstructors_B_index"
  ON "_CurriculumCourseInstructors"("B");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = '_CurriculumCourseInstructors_A_fkey'
  ) THEN
    ALTER TABLE "_CurriculumCourseInstructors"
      ADD CONSTRAINT "_CurriculumCourseInstructors_A_fkey"
      FOREIGN KEY ("A") REFERENCES "CurriculumCourse"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = '_CurriculumCourseInstructors_B_fkey'
  ) THEN
    ALTER TABLE "_CurriculumCourseInstructors"
      ADD CONSTRAINT "_CurriculumCourseInstructors_B_fkey"
      FOREIGN KEY ("B") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END$$;
