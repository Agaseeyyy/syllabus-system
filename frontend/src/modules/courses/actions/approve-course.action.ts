"use server";

import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";
import { submitCourse } from "@/modules/courses/lib/submit-course";

export async function approveCourse(payload: { courseId: string }) {
  // ADMIN also passes requireUser's allowed-roles check, matching the backend
  // route where ADMIN bypasses requireRole(PC).
  await requireUser([ROLES.PC]);
  return submitCourse(
    "POST",
    `/v1/courses/${payload.courseId}/approve`,
    {},
    "Failed to approve course",
  );
}
