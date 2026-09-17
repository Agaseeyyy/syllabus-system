-- Reviewers get one admin-assigned program, but a program can have several
-- reviewers. The single `program.chairId` column could not express that, so
-- the FK moves to the user row.
ALTER TABLE "user" ADD COLUMN "programId" TEXT;

-- Carry the existing assignments over from the join table, one program per
-- user (it was only ever seeded one-per-user).
UPDATE "user"
SET "programId" = "program_chair"."programId"
FROM "program_chair"
WHERE "program_chair"."userId" = "user"."id";

CREATE INDEX "user_programId_idx" ON "user"("programId");
ALTER TABLE "user" ADD CONSTRAINT "user_programId_fkey" FOREIGN KEY ("programId") REFERENCES "program"("id") ON DELETE SET NULL ON UPDATE CASCADE;

DROP TABLE "program_chair";
ALTER TABLE "program" DROP CONSTRAINT IF EXISTS "program_chairId_fkey";
ALTER TABLE "program" DROP COLUMN IF EXISTS "chairId";
