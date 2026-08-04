"use server";

import { revalidatePath } from "next/cache";

import { authHeaders } from "@/shared/lib/auth-headers";
import { API_BASE_URL } from "@/shared/lib/config/constants";

export async function resolveComment(
  id: string,
  activityLogId: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus/${id}/resolve-revisions`, {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({ activityLogId }),
    });
    if (!res.ok) return { ok: false, error: `API Error: ${res.statusText}` };
    revalidatePath(`/instructors/syllabi-list/${id}`);
    revalidatePath(`/program-chair/review-queue/${id}`);
    return { ok: true };
  } catch (error) {
    console.error(error);
    return { ok: false, error: "Unable to resolve comment" };
  }
}
