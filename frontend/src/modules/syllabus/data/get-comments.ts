import "server-only";

import { authHeaders } from "@/shared/lib/auth-headers";
import { API_BASE_URL } from "@/shared/lib/config/constants";

import type { ActivityLog } from "@/shared/types/approval";

export async function getComments(id: string): Promise<ActivityLog[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus/${id}/comments`, {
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
