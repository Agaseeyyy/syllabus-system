-- Assignment requests enabled instructors to join placements or request co-instructors.
-- Course roster changes are now managed directly by Program Chairs.
DROP TABLE IF EXISTS "course_assignment_request";

DROP TYPE IF EXISTS "AssignmentRequestStatus";
DROP TYPE IF EXISTS "AssignmentRequestKind";
