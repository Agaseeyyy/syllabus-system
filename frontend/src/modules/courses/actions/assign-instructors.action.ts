"use server";

import { requireUser } from "@/shared/lib/auth/require-user";
import { submitCourse } from "@/modules/courses/lib/submit-course";

export async function assignInstructors(payload: {
  courseId: string;
  programId: string;
  instructorIds: string[];
}) {
  await requireUser();
  return submitCourse(
    "POST",
    `/v1/courses/${payload.courseId}/assign-instructors`,
    {
      programId: payload.programId,
      instructorIds: payload.instructorIds,
    },
    "Failed to assign instructors",
  );
}
