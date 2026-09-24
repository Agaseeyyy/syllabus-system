import "server-only";

import { formatDistanceToNowStrict } from "date-fns";
import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { SyllabiCard, Syllabus } from "@/modules/dashboard/types";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult } from "@/shared/lib/fetch-result";
import { toUiSyllabusStatus } from "@/shared/utils/utils";

export type GetInstructorDashboardResult =
  | { ok: true; data: SyllabiCard[] }
  | { ok: false; error: string };

/** Map an API syllabus status to a color accent key used in the dashboard UI. */
function colorFromStatus(status: Syllabus["status"]): SyllabiCard["color"] {
  const map: Record<Syllabus["status"], SyllabiCard["color"]> = {
    DRAFT: "chart-1",
    PENDING: "chart-3",
    REVISION: "destructive",
    APPROVED: "chart-2",
  };
  return map[status];
}

/**
 * Loads the cards shown on the instructor dashboard. Returns a typed result
 * instead of throwing so consumers can render an error state.
 */
export const getInstructorDashboard = cache(
  async (): Promise<GetInstructorDashboardResult> => {
    // Redirects when there is no session or the role is wrong.
    await requireUser([ROLES.INSTRUCTOR]);

    const result = await fetchResult<Syllabus[]>(`${API_BASE_URL}/v1/dashboard`, "dashboard");
    if (!result.ok) return result;

    const cards: SyllabiCard[] = result.data.map((item) => ({
      id: item.id,
      courseCode: item.courseCode,
      title: item.title,
      updatedAt: `Updated ${formatDistanceToNowStrict(
        new Date(item.updatedAt),
        { addSuffix: true },
      )}`,
      completion: item.completionPercentage ?? 0,
      status: toUiSyllabusStatus(item.status),
      color: colorFromStatus(item.status),
    }));

    return { ok: true, data: cards };
  },
);
