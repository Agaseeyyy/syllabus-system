"use server";

import { requireUser } from "@/shared/lib/auth/require-user";
import { submitCourse } from "@/modules/courses/lib/submit-course";

export async function assignInstructors(payload: {
  courseId: string;
  curriculumId: string;
  instructorIds: string[];
}) {
  await requireUser();
  return submitCourse(
    "POST",
    `/v1/courses/${payload.courseId}/assign-instructors`,
    {
      curriculumId: payload.curriculumId,
      instructorIds: payload.instructorIds,
    },
    "Failed to assign instructors",
  );
}
