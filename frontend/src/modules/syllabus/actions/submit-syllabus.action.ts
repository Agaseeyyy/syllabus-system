"use server";

import { revalidatePath } from "next/cache";

import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";

export async function submitSyllabus(id: string): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser();
  if (!user) return { ok: false, error: "Unauthorized" };

  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus/${id}/submit`, {
      method: "POST",
      headers: await authHeaders(),
    });
    if (!res.ok) return { ok: false, error: `API Error: ${res.statusText}` };
    revalidatePath(`/program-chair/review-queue/${id}`);
    revalidatePath(`/instructors/syllabi-list/${id}`);
    return { ok: true };
  } catch (error) {
    console.error(error);
    return { ok: false, error: "Unable to submit syllabus for review" };
  }
}
