-- AlterTable
ALTER TABLE "syllabus" RENAME COLUMN "finalizedAt" TO "checkedAt";
ALTER TABLE "syllabus" DROP COLUMN "releasedAt";

-- AlterEnum
-- Rename FINALIZED -> CHECKED and drop RELEASED from the enum.
CREATE TYPE "ActivityAction_new" AS ENUM (
  'CREATED',
  'UPDATED',
  'SUBMITTED',
  'APPROVED',
  'REJECTED',
  'REVISION_REQUESTED',
  'REVISION_RESOLVED',
  'CHECKED'
);
ALTER TABLE "activity_logs"
ALTER COLUMN "action" TYPE "ActivityAction_new" USING (
  CASE "action"::text
    WHEN 'FINALIZED' THEN 'CHECKED'::text
    ELSE "action"::text
  END
)::"ActivityAction_new";
DROP TYPE "ActivityAction";
ALTER TYPE "ActivityAction_new" RENAME TO "ActivityAction";
