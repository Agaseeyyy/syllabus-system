import "server-only";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";

import type { ActivityLog } from "@/shared/types/approval";

// Both the activity timeline and the comments thread are `resources` lists of
// ActivityLog off the syllabus API, and both degrade to an empty list on any
// failure, so a missing section never blocks the detail page.
export async function fetchSyllabusActivityList(
  id: string,
  resource: "activity" | "comments",
): Promise<ActivityLog[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus/${id}/${resource}`, {
      headers: await authHeaders(),
    });
    if (!res.ok) return [];
    const json = await res.json();
    return (json.resources ?? []) as ActivityLog[];
  } catch (error) {
    console.error(error);
    return [];
  }
}
