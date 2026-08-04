"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { requireUser } from "@/modules/auth/data/require-user";
import { API_BASE_URL } from "@/shared/config/constants";

export type FinalizationResult =
  | { ok: true; message?: string }
  | { ok: false; error: string };

function authHeaders() {
  return headers().then((h) => ({
    "Content-Type": "application/json",
    Cookie: h.get("cookie") ?? "",
  }));
}

export async function finalizeSyllabus({
  syllabusId,
}: {
  syllabusId: string;
}): Promise<FinalizationResult> {
  const user = await requireUser();
  if (!user) return { ok: false, error: "Unauthorized" };

  try {
    const res = await fetch(
      `${API_BASE_URL}/v1/syllabus/${syllabusId}/finalize`,
      {
        method: "POST",
        headers: await authHeaders(),
      },
    );
    if (!res.ok) return { ok: false, error: `API Error: ${res.statusText}` };
    revalidatePath(`/dean-staff/finalization-queue/${syllabusId}`);
    revalidatePath("/dean-staff/finalization-queue");
    return { ok: true };
  } catch (error) {
    console.error(error);
    return { ok: false, error: "Unable to finalize syllabus" };
  }
}

export async function releaseSyllabus({
  syllabusId,
}: {
  syllabusId: string;
}): Promise<FinalizationResult> {
  const user = await requireUser();
  if (!user) return { ok: false, error: "Unauthorized" };

  try {
    const res = await fetch(
      `${API_BASE_URL}/v1/syllabus/${syllabusId}/release`,
      {
        method: "POST",
        headers: await authHeaders(),
      },
    );
    if (!res.ok) return { ok: false, error: `API Error: ${res.statusText}` };
    revalidatePath(`/dean-staff/finalization-queue/${syllabusId}`);
    revalidatePath("/dean-staff/finalization-queue");
    return { ok: true };
  } catch (error) {
    console.error(error);
    return { ok: false, error: "Unable to release syllabus" };
  }
}

export async function returnSyllabusToQueue({
  syllabusId,
  reason,
}: {
  syllabusId: string;
  reason: string;
}): Promise<FinalizationResult> {
  const user = await requireUser();
  if (!user) return { ok: false, error: "Unauthorized" };

  try {
    const res = await fetch(
      `${API_BASE_URL}/v1/syllabus/${syllabusId}/return`,
      {
        method: "POST",
        headers: await authHeaders(),
        body: JSON.stringify({ note: reason }),
      },
    );
    if (!res.ok) return { ok: false, error: `API Error: ${res.statusText}` };
    revalidatePath(`/dean-staff/finalization-queue/${syllabusId}`);
    revalidatePath("/dean-staff/finalization-queue");
    return { ok: true };
  } catch (error) {
    console.error(error);
    return { ok: false, error: "Unable to return syllabus to queue" };
  }
}
