"use server";

import { revalidatePath } from "next/cache";

import { authHeaders } from "@/shared/lib/auth-headers";
import { API_BASE_URL } from "@/shared/lib/config/constants";

import type { RevisionNote } from "@/shared/types/approval";

export async function requestRevision(
  id: string,
  notes: RevisionNote[],
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus/${id}/request-revision`, {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({ notes }),
    });
    if (!res.ok) return { ok: false, error: `API Error: ${res.statusText}` };
    revalidatePath(`/program-chair/review-queue/${id}`);
    revalidatePath(`/instructors/syllabi-list/${id}`);
    return { ok: true };
  } catch (error) {
    console.error(error);
    return { ok: false, error: "Unable to request revision" };
  }
}
