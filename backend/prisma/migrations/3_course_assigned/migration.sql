-- Course roster changes notify freshly assigned instructors (NotificationType
-- enum extension only). Written by hand: `migrate dev` detected pre-existing
-- drift in the shared dev DB (template compiler columns outside migration
-- history) and a reset would discard data.

ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'COURSE_ASSIGNED';
