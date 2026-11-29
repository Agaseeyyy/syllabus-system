"use server";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import type { ApiResult } from "@/shared/lib/fetch-result";
import type { SyllabusCreationContext } from "../types/creation-context";

export async function getCreationContext(
  courseId: string,
  programId: string,
): Promise<ApiResult<SyllabusCreationContext>> {
  await requireUser();
  if (!courseId || !programId)
    return { ok: false, error: "Select a course with a program placement." };
  try {
    const response = await fetch(
      `${API_BASE_URL}/v1/syllabus/creation-context?${new URLSearchParams({ courseId, programId })}`,
      { headers: await authHeaders(), cache: "no-store" },
    );
    const data = await response.json();
    if (!response.ok)
      return {
        ok: false,
        error: data.message ?? "Could not load course standards. Select the course again to retry.",
      };
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      error: "Could not connect to the server. Select the course again to retry.",
    };
  }
}
