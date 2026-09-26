"use server";

import { updateTag } from "next/cache";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";

import { readApiError } from "@/modules/syllabus/utils/api-error";

export type SetSyllabusPublicShareResult =
  | { ok: true; isPublic: boolean; token: string | null }
  | { ok: false; error: string };

/**
 * Toggle (or ensure) public sharing on an approved syllabus and return the
 * updated share state so callers can refresh their UI without a refetch.
 * Authorization for the share itself is enforced by the backend.
 */
export async function setSyllabusPublicShare(
  id: string,
  isPublic: boolean,
): Promise<SetSyllabusPublicShareResult> {
  // Redirects when there is no session.
  await requireUser();

  try {
    const res = await fetch(
      `${API_BASE_URL}/v1/syllabus/${encodeURIComponent(id)}/public-share`,
      {
        method: "PATCH",
        headers: await authHeaders(),
        body: JSON.stringify({ isPublic }),
      },
    );

    if (!res.ok) {
      return { ok: false, error: await readApiError(res) };
    }

    const body = await res.json().catch(() => ({}));
    const updated = body?.resources ?? {};

    updateTag("syllabus");
    return {
      ok: true,
      isPublic: Boolean(updated.isPublic),
      token: updated.publicShareToken ?? null,
    };
  } catch (error) {
    console.error(error);
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Could not update share link. Try again.",
    };
  }
}
