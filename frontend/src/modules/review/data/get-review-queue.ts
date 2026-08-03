import "server-only";

import { cache } from "react";
import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/config/constants";
import type { ReviewQueueItem, ReviewQueueStatus } from "@/modules/review/types/queue";

export type ReviewQueueStatsData = {
  pendingCount: number;
  underRevisionCount: number;
  approvedYtdCount: number;
  draftCount: number;
};

export type GetReviewQueueResult =
  | { ok: true; data: { items: ReviewQueueItem[]; stats: ReviewQueueStatsData } }
  | { ok: false; error: string };

/** Backend SyllabusStatus enum -> review-queue display label. */
const STATUS_LABEL: Record<string, ReviewQueueStatus> = {
  PENDING: "Pending Review",
};

/** Statuses that belong in the PC review queue (need PC action).
 * REVISION is excluded: it means the instructor is actively revising and must
 * resubmit (status returns to PENDING) before the chair can act again.
 */
const REVIEW_STATUSES = new Set(["PENDING"]);

function getInitials(name: string): string {
  const parts = name
    .replace(/\./g, "")
    .split(/\s+/)
    .filter((p) => p.length > 0);
  const titles = new Set(["dr", "prof", "mr", "ms", "mrs", "engr", "arch"]);
  const significant = parts.filter((p) => !titles.has(p.toLowerCase()));
  const pick = significant.length ? significant : parts;
  const first = pick[0]?.[0] ?? "";
  const last = pick.length > 1 ? (pick[pick.length - 1][0] ?? "") : "";
  return (first + last).toUpperCase();
}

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

type RawSyllabus = {
  id: string;
  status: string;
  updatedAt: string;
  courses?: { courseCode?: string; title?: string } | null;
  instructors?: { id: string; name: string }[];
};

function mapToQueueItem(s: RawSyllabus): ReviewQueueItem {
  const name = s.instructors?.[0]?.name ?? "Unknown Faculty";
  const updated = new Date(s.updatedAt);
  return {
    id: s.id,
    facultyName: name,
    facultyPosition: undefined,
    facultyInitials: getInitials(name),
    courseCode: s.courses?.courseCode ?? "",
    courseTitle: s.courses?.title ?? "",
    submissionDate: dateFmt.format(updated),
    submissionTime: timeFmt.format(updated),
    status: STATUS_LABEL[s.status] ?? ("Pending Review" as ReviewQueueStatus),
  };
}

export const getReviewQueue = cache(async (): Promise<GetReviewQueueResult> => {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus`, {
      headers: await headers(),
      cache: "no-store",
    });

    if (!res.ok) {
      return {
        ok: false,
        error: `Failed to load review queue: ${res.statusText}`,
      };
    }

    const syllabi = (await res.json()) as RawSyllabus[];

    const items = syllabi
      .filter((s) => REVIEW_STATUSES.has(s.status))
      .map(mapToQueueItem);

    const stats: ReviewQueueStatsData = {
      pendingCount: syllabi.filter((s) => s.status === "PENDING").length,
      underRevisionCount: syllabi.filter((s) => s.status === "REVISION").length,
      approvedYtdCount: syllabi.filter((s) => s.status === "APPROVED").length,
      draftCount: syllabi.filter((s) => s.status === "DRAFT").length,
    };

    return { ok: true, data: { items, stats } };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
});
