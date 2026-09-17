-- 1) Promote the plain tsvector column to GENERATED ALWAYS AS ... STORED.
--    A column cannot be altered in place to generated, so it is recreated.
ALTER TABLE "book_chunk" DROP COLUMN "searchVector";

ALTER TABLE "book_chunk"
  ADD COLUMN "searchVector" tsvector GENERATED ALWAYS AS (
    to_tsvector('english', "content")
  ) STORED;

CREATE INDEX "book_chunk_searchVector_idx" ON "book_chunk" USING GIN ("searchVector");

-- 2) Trigram (fuzzy) search indexes for book title / author name lookups.
CREATE INDEX IF NOT EXISTS "book_title_trgm_idx"
  ON "book"
  USING GIN (title gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "author_name_trgm_idx"
  ON "author"
  USING GIN (name gin_trgm_ops);

-- 3) Partial unique index: one active syllabus per course/curriculum/year;
--    archived rows are exempt. IS DISTINCT FROM is used rather than != so
--    that archived IS NULL rows are still covered by the constraint.
CREATE UNIQUE INDEX "syllabus_courseId_curriculumId_academicYear_active_key"
  ON "syllabus"("courseId", "curriculumId", "academicYear")
  WHERE "archived" IS DISTINCT FROM true;
