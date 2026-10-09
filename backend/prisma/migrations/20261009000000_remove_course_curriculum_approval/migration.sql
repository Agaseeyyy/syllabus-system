-- Remove the course/curriculum approval workflow that was reverted at the
-- application layer. This drops the ReviewStatus enum and the status/createdById
-- columns from courses + curriculum, and removes the four approval-only values
-- from NotificationType.

-- Legacy notification rows still referencing the removed enum values would make
-- the ALTER ... TYPE cast below fail, so delete them first.
DELETE FROM "notification"
WHERE "type"::text IN (
  'COURSE_PENDING_APPROVAL',
  'CURRICULUM_PENDING_APPROVAL',
  'COURSE_APPROVED',
  'CURRICULUM_APPROVED'
);

-- AlterEnum: recreate NotificationType without the four approval values.
CREATE TYPE "NotificationType_new" AS ENUM (
  'SYLLABUS_SUBMITTED',
  'SYLLABUS_APPROVED',
  'SYLLABUS_REVISION_REQUESTED',
  'SYLLABUS_RETURNED',
  'COURSE_ASSIGNED',
  'ASSIGNMENT_APPROVAL_REQUESTED',
  'ASSIGNMENT_REQUEST_RESOLVED'
);
ALTER TABLE "notification"
  ALTER COLUMN "type" TYPE "NotificationType_new"
  USING ("type"::text::"NotificationType_new");
ALTER TYPE "NotificationType" RENAME TO "NotificationType_old";
ALTER TYPE "NotificationType_new" RENAME TO "NotificationType";
DROP TYPE "public"."NotificationType_old";

-- DropForeignKey
ALTER TABLE "courses" DROP CONSTRAINT "courses_createdById_fkey";
ALTER TABLE "curriculum" DROP CONSTRAINT "curriculum_createdById_fkey";

-- DropIndex
DROP INDEX "courses_status_idx";
DROP INDEX "curriculum_status_idx";

-- AlterTable
ALTER TABLE "courses" DROP COLUMN "createdById", DROP COLUMN "status";
ALTER TABLE "curriculum" DROP COLUMN "createdById", DROP COLUMN "status";

-- DropEnum
DROP TYPE "ReviewStatus";
