import "server-only";

import { formatDistanceToNowStrict } from "date-fns";
import { ROLES } from "@/shared/constants/roles";
import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { SyllabiCard, Syllabus } from "@/modules/dashboard/types";
import { API_BASE_URL } from "@/shared/lib/api";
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
    const user = await requireUser([ROLES.INSTRUCTOR]);
    if (!user) return { ok: false, error: "Unauthorized" };

    try {
      const res = await fetch(`${API_BASE_URL}/v1/dashboard`, {
        cache: "no-store",
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
      });

      if (!res.ok) {
        return {
          ok: false,
          error: `Failed to fetch dashboard: ${res.statusText}`,
        };
      }

      const json = (await res.json()) as Syllabus[];

      const cards: SyllabiCard[] = json.map((item) => ({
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
    } catch (err) {
      console.error(err);
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Network error",
      };
    }
  },
);
