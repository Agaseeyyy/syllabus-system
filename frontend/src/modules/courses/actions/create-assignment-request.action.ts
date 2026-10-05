"use server";

import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";
import { submitCourse } from "@/modules/courses/lib/submit-course";

/**
 * Asks to join a placement (all targets are the caller) or to seat colleagues on
 * one (targets include others). The backend derives the kind from this shape and
 * decides between a free self-join onto an empty roster and a request needing
 * approval. Only a teacher who is not already on the roster uses this; a chair or
 * admin edits the roster directly, so ADMIN alone passes this role guard.
 */
export async function createAssignmentRequest(payload: {
  courseId: string;
  curriculumId: string;
  targetUserIds: string[];
}) {
  await requireUser([ROLES.INSTRUCTOR]);
  return submitCourse(
    "POST",
    `/v1/courses/${payload.courseId}/assignment-requests`,
    {
      curriculumId: payload.curriculumId,
      targetUserIds: payload.targetUserIds,
    },
    "Failed to send the assignment request",
  );
}
