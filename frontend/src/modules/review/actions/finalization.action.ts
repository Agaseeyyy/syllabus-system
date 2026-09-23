"use server";

import { revalidatePath } from "next/cache";

import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";
import { API_BASE_URL } from "@/shared/lib/api";

export type FinalizationResult =
  | { ok: true; message?: string }
  | { ok: false; error: string };

export async function checkSyllabus({
  syllabusId,
}: {
  syllabusId: string;
}): Promise<FinalizationResult> {
  const user = await requireUser([ROLES.STAFF]);
  if (!user) return { ok: false, error: "You must sign in first." };

  try {
    const res = await fetch(
      `${API_BASE_URL}/v1/syllabus/${syllabusId}/check`,
      {
        method: "POST",
        headers: await authHeaders(),
      },
    );
    if (!res.ok) return { ok: false, error: `API Error: ${res.statusText}` };
    revalidatePath(`/dean-staff/print-queue/${syllabusId}`);
    revalidatePath("/dean-staff/print-queue");
    return { ok: true };
  } catch (error) {
    console.error(error);
    return { ok: false, error: "Could not mark syllabus as checked. Try again." };
  }
}

export async function returnSyllabusForRevision({
  syllabusId,
  reason,
}: {
  syllabusId: string;
  reason: string;
}): Promise<FinalizationResult> {
  const user = await requireUser([ROLES.STAFF]);
  if (!user) return { ok: false, error: "You must sign in first." };

  try {
    const res = await fetch(
      `${API_BASE_URL}/v1/syllabus/${syllabusId}/return-for-revision`,
      {
        method: "POST",
        headers: await authHeaders(),
        body: JSON.stringify({ note: reason }),
      },
    );
    if (!res.ok) return { ok: false, error: `API Error: ${res.statusText}` };
    revalidatePath(`/dean-staff/print-queue/${syllabusId}`);
    revalidatePath("/dean-staff/print-queue");
    return { ok: true };
  } catch (error) {
    console.error(error);
    return { ok: false, error: "Could not return syllabus for revision. Try again." };
  }
}
