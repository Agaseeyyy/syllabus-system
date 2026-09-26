"use server";

import { revalidatePath, updateTag } from "next/cache";

import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";
import { API_BASE_URL } from "@/shared/lib/api";

export type FinalizationResult =
  | { ok: true; message?: string }
  | { ok: false; error: string };

async function postFinalization(
  syllabusId: string,
  path: string,
  failureMessage: string,
  body?: Record<string, unknown>,
): Promise<FinalizationResult> {
  try {
    const encodedId = encodeURIComponent(syllabusId);
    const encodedPath = encodeURIComponent(path);
    const res = await fetch(
      `${API_BASE_URL}/v1/syllabus/${encodedId}/${encodedPath}`,
      {
        method: "POST",
        headers: await authHeaders(),
        ...(body ? { body: JSON.stringify(body) } : undefined),
      },
    );
    if (!res.ok) return { ok: false, error: `API Error: ${res.statusText}` };
    updateTag("syllabus");
    revalidatePath(`/dean-staff/print-queue/${syllabusId}`);
    revalidatePath("/dean-staff/print-queue");
    return { ok: true };
  } catch (error) {
    console.error(error);
    return { ok: false, error: failureMessage };
  }
}

export async function checkSyllabus({
  syllabusId,
}: {
  syllabusId: string;
}): Promise<FinalizationResult> {
  // Redirects when there is no session.
  await requireUser([ROLES.STAFF]);

  return postFinalization(
    syllabusId,
    "check",
    "Could not mark syllabus as checked. Try again.",
  );
}

export async function returnSyllabusForRevision({
  syllabusId,
  reason,
}: {
  syllabusId: string;
  reason: string;
}): Promise<FinalizationResult> {
  // Redirects when there is no session.
  await requireUser([ROLES.STAFF]);

  return postFinalization(
    syllabusId,
    "return-for-revision",
    "Could not return syllabus for revision. Try again.",
    { note: reason },
  );
}
