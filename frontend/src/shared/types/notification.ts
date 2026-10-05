// ─── Shared Notification Types ────────────────────────────────────────────────
// Mirrors the backend NotificationType enum and the GET /api/v1/notifications
// payload (backend/src/modules/notifications).

export type NotificationType =
  | "SYLLABUS_SUBMITTED"
  | "SYLLABUS_APPROVED"
  | "SYLLABUS_REVISION_REQUESTED"
  | "SYLLABUS_RETURNED"
  // Course roster change: the recipient can start creating the syllabus.
  | "COURSE_ASSIGNED"
  // PC approval workflow: pending notifies the chairs, approved the creator.
  | "COURSE_PENDING_APPROVAL"
  | "CURRICULUM_PENDING_APPROVAL"
  | "COURSE_APPROVED"
  | "CURRICULUM_APPROVED"
  // Assignment approval workflow (Feature C); no backend producer yet.
  | "ASSIGNMENT_APPROVAL_REQUESTED"
  | "ASSIGNMENT_REQUEST_RESOLVED";

export type AppNotification = {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  syllabusId: string | null;
  // Catalog entity the event is about (approval workflow); lets a click land on
  // the exact list the item lives in, pre-filtered when review is needed.
  courseId: string | null;
  curriculumId: string | null;
  actorId: string | null;
  readAt: string | null;
  createdAt: string;
};
