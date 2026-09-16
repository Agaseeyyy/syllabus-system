import type { ReviewQueueItem, ReviewQueueStatus } from "@/modules/review/types/queue";
import { getInitials } from "@/shared/utils/initials";

/** Backend SyllabusStatus enum -> review-queue display label. */
const STATUS_LABEL: Record<string, ReviewQueueStatus> = {
  PENDING: "Pending Review",
  APPROVED: "Approved",
  REVISION: "Revision Needed",
};

export type RawQueueItem = {
  id: string;
  status: string;
  updatedAt: string;
  courseCode?: string;
  courseTitle?: string;
  facultyName?: string;
  facultyImage?: string | null;
  program?: string;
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

export function mapToQueueItem(s: RawQueueItem): ReviewQueueItem {
  const name = s.facultyName ?? "Unknown Faculty";
  const updated = new Date(s.updatedAt);
  return {
    id: s.id,
    facultyName: name,
    facultyPosition: undefined,
    facultyInitials: getInitials(name),
    facultyImage: s.facultyImage ?? null,
    courseCode: s.courseCode ?? "",
    courseTitle: s.courseTitle ?? "",
    program: s.program ?? "",
    submissionDate: dateFmt.format(updated),
    submissionTime: timeFmt.format(updated),
    status: STATUS_LABEL[s.status] ?? ("Pending Review" as ReviewQueueStatus),
  };
}
