"use server";

import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";
import { submitCourse } from "@/modules/courses/lib/submit-course";

export type AssignmentRequestResolution = "approve" | "reject" | "cancel";

/**
 * Decides or withdraws an assignment request. The backend authorises each
 * transition independently (approve/reject by the roster or the chair, cancel by
 * the requester only) and guards on PENDING, so a double click is a no-op.
 * ADMIN bypasses those role checks, matching requireUser allowing ADMIN through.
 */
export async function resolveAssignmentRequest(payload: {
  requestId: string;
  action: AssignmentRequestResolution;
}) {
  await requireUser([ROLES.INSTRUCTOR, ROLES.PC]);
  return submitCourse(
    "POST",
    `/v1/courses/assignment-requests/${payload.requestId}/${payload.action}`,
    {},
    `Failed to ${payload.action} the request`,
  );
}
