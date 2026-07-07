import { formatDistanceToNowStrict } from "date-fns";
import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/config/constants";
import { toUiSyllabusStatus } from "@/shared/lib/utils";
import { requireUser } from "@/modules/auth/data/require-user";

import type { SyllabiCard, Syllabus } from "@/modules/dashboard/types";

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

export async function getInstructorDashboard(): Promise<SyllabiCard[]> {
  await requireUser();
  try {
    const res = await fetch(`${API_BASE_URL}/v1/dashboard`, {
      cache: "no-store",
      headers: await headers(),
    });

    if (!res.ok)
      throw new Error(`Failed to fetch dashboard: ${res.statusText}`);

    const json = await res.json();

    const cards = json.map((item: Syllabus): SyllabiCard => {
      return {
        id: item.id,
        courseCode: item.courseCode,
        title: item.title,
        updatedAt: `Updated ${formatDistanceToNowStrict(new Date(item.updatedAt), { addSuffix: true })}`,
        completion: item.completionPercentage ?? 0,
        status: toUiSyllabusStatus(item.status),
        color: colorFromStatus(item.status),
      };
    });

    return cards;
  } catch (err) {
    console.error(err);
    throw err;
  }
}
