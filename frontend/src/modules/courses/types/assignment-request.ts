/**
 * Assignment-request flow (Feature C). Mirrors the backend
 * `CourseAssignmentRequest` serialisation in
 * backend/src/modules/courses/assignment-requests.service.js (REQUEST_INCLUDE):
 * a request row plus its requester, target and the placement it targets.
 */

/** Derived server-side from the request shape; never trusted from the client. */
export type AssignmentRequestKind = "SELF_JOIN" | "ADD_INSTRUCTOR";

export type AssignmentRequestStatus =
  | "PENDING"
  | "APPROVED"
  | "REJECTED"
  | "CANCELLED";

/** The `{ id, name, email }` user projection the backend selects for both sides. */
export type AssignmentRequestUser = {
  id: string;
  name: string;
  email: string;
};

/** The placement a request targets, as the request `include` serialises it. */
export type AssignmentRequestPlacement = {
  id: string;
  curriculumId: string;
  courseId: string;
  semester: string;
  instructors: { id: string; name: string }[];
  course: { id: string; courseCode: string; title: string } | null;
  curriculum: { id: string; name: string; programId: string } | null;
};

export type AssignmentRequest = {
  id: string;
  curriculumCourseId: string;
  requesterId: string;
  targetId: string;
  kind: AssignmentRequestKind;
  status: AssignmentRequestStatus;
  resolvedById: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  requester: AssignmentRequestUser;
  target: AssignmentRequestUser;
  placement: AssignmentRequestPlacement;
};
