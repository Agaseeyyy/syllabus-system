-- The faculty cache is a pure roster. Instructor matching happens at run time
-- against User.siasInstructorCode and unique normalized User.name, so the
-- stored link and its unique index are removed. Additive to all other tables.

ALTER TABLE "sias_faculty" DROP CONSTRAINT IF EXISTS "sias_faculty_userId_fkey";
DROP INDEX IF EXISTS "sias_faculty_userId_key";
ALTER TABLE "sias_faculty" DROP COLUMN IF EXISTS "userId";
