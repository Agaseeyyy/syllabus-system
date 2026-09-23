"use server";

import { revalidatePath } from "next/cache";
import { ROLES } from "@/shared/constants/roles";

import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";

import type { RevisionNote } from "@/shared/types/approval";

export async function requestRevision(
  id: string,
  notes: RevisionNote[],
): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser([ROLES.PC]);
  if (!user) return { ok: false, error: "You must sign in first." };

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
    return { ok: false, error: "Could not request revision. Try again." };
  }
}
