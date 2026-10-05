-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('PENDING', 'APPROVED');

-- CreateEnum
CREATE TYPE "AssignmentRequestKind" AS ENUM ('SELF_JOIN', 'ADD_INSTRUCTOR');

-- CreateEnum
CREATE TYPE "AssignmentRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'COURSE_PENDING_APPROVAL';
ALTER TYPE "NotificationType" ADD VALUE 'CURRICULUM_PENDING_APPROVAL';
ALTER TYPE "NotificationType" ADD VALUE 'COURSE_APPROVED';
ALTER TYPE "NotificationType" ADD VALUE 'CURRICULUM_APPROVED';
ALTER TYPE "NotificationType" ADD VALUE 'ASSIGNMENT_APPROVAL_REQUESTED';
ALTER TYPE "NotificationType" ADD VALUE 'ASSIGNMENT_REQUEST_RESOLVED';

-- AlterTable
ALTER TABLE "courses" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "status" "ReviewStatus" NOT NULL DEFAULT 'APPROVED';

-- AlterTable
ALTER TABLE "curriculum" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "status" "ReviewStatus" NOT NULL DEFAULT 'APPROVED';

-- AlterTable
ALTER TABLE "system_settings" ADD COLUMN     "syllabusDeadlineAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "course_assignment_request" (
    "id" TEXT NOT NULL,
    "curriculumCourseId" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "kind" "AssignmentRequestKind" NOT NULL,
    "status" "AssignmentRequestStatus" NOT NULL DEFAULT 'PENDING',
    "resolvedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "course_assignment_request_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "course_assignment_request_curriculumCourseId_status_idx" ON "course_assignment_request"("curriculumCourseId", "status");

-- CreateIndex
CREATE INDEX "course_assignment_request_targetId_status_idx" ON "course_assignment_request"("targetId", "status");

-- CreateIndex
CREATE INDEX "course_assignment_request_requesterId_status_idx" ON "course_assignment_request"("requesterId", "status");

-- CreateIndex
CREATE INDEX "course_assignment_request_status_idx" ON "course_assignment_request"("status");

-- CreateIndex
CREATE INDEX "courses_status_idx" ON "courses"("status");

-- CreateIndex
CREATE INDEX "curriculum_status_idx" ON "curriculum"("status");

-- AddForeignKey
ALTER TABLE "curriculum" ADD CONSTRAINT "curriculum_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "courses" ADD CONSTRAINT "courses_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_assignment_request" ADD CONSTRAINT "course_assignment_request_curriculumCourseId_fkey" FOREIGN KEY ("curriculumCourseId") REFERENCES "curriculum_course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_assignment_request" ADD CONSTRAINT "course_assignment_request_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_assignment_request" ADD CONSTRAINT "course_assignment_request_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_assignment_request" ADD CONSTRAINT "course_assignment_request_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
