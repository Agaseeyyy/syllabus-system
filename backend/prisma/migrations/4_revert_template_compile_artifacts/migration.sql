-- Revert the compile-time tokenization artifacts (feature rolled back in the
-- service layer; the columns are unreferenced and were left empty).
ALTER TABLE "template" DROP COLUMN IF EXISTS "compiledPath";
ALTER TABLE "template" DROP COLUMN IF EXISTS "sourceHash";
ALTER TABLE "template" DROP COLUMN IF EXISTS "compileMeta";
