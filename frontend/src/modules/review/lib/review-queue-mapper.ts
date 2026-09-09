import type { ReviewQueueItem, ReviewQueueStatus } from "@/modules/review/types/queue";
import { getInitials } from "@/shared/utils/initials";

/** Backend SyllabusStatus enum -> review-queue display label. */
const STATUS_LABEL: Record<string, ReviewQueueStatus> = {
  PENDING: "Pending Review",
};

/** Statuses that belong in the PC review queue (need PC action).
 * REVISION is excluded: it means the instructor is actively revising and must
 * resubmit (status returns to PENDING) before the chair can act again.
 */
export const REVIEW_STATUSES = new Set(["PENDING"]);

export type RawSyllabus = {
  id: string;
  status: string;
  updatedAt: string;
  courses?: { courseCode?: string; title?: string } | null;
  instructors?: { id: string; name: string; image?: string | null }[];
};

const dateFmt = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "2-digit",
  year: "numeric",
});

const timeFmt = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

export function mapToQueueItem(s: RawSyllabus): ReviewQueueItem {
  const name = s.instructors?.[0]?.name ?? "Unknown Faculty";
  const updated = new Date(s.updatedAt);
  return {
    id: s.id,
    facultyName: name,
    facultyPosition: undefined,
    facultyInitials: getInitials(name),
    facultyImage: s.instructors?.[0]?.image ?? null,
    courseCode: s.courses?.courseCode ?? "",
    courseTitle: s.courses?.title ?? "",
    submissionDate: dateFmt.format(updated),
    submissionTime: timeFmt.format(updated),
    status: STATUS_LABEL[s.status] ?? ("Pending Review" as ReviewQueueStatus),
  };
}
