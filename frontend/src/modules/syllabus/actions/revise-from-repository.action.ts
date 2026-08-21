"use server";

import { headers } from "next/headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import { readApiError } from "@/modules/syllabus/utils/api-error";

export type ReviseFromRepositoryState =
  | null
  | { ok: true; syllabusId?: string; message?: string }
  | { ok: false; error: string; errors?: Record<string, string[]> };

export async function reviseFromRepository(
  _prevState: ReviseFromRepositoryState,
  formData: FormData
): Promise<ReviseFromRepositoryState> {
  await requireUser();

  const sourceRepositoryId = formData.get("sourceRepositoryId") as string | null;
  const courseId = formData.get("courseId") as string | null;
  const curriculumId = formData.get("curriculumId") as string | null;
  const academicYear = formData.get("academicYear") as string | null;
  const templateId = formData.get("templateId") as string | null;
  const instruction = formData.get("instruction") as string | null;

  if (!sourceRepositoryId) {
    return { ok: false, error: "Please select a repository syllabus to revise from." };
  }

  // Prefer explicit revise endpoint; fallback to draft?sourceRepositoryId=
  const useReviseEndpoint = true;
  const url = useReviseEndpoint
    ? `${process.env.NEXT_PUBLIC_API_URL}/api/v1/syllabus/revise`
    : `${process.env.NEXT_PUBLIC_API_URL}/api/v1/syllabus/draft?sourceRepositoryId=${encodeURIComponent(sourceRepositoryId)}`;

  const body: Record<string, unknown> = {
    sourceRepositoryId,
    ...(courseId ? { courseId } : {}),
    ...(curriculumId ? { curriculumId } : {}),
    ...(academicYear ? { academicYear } : {}),
    ...(templateId ? { templateId } : {}),
    ...(instruction ? { instruction } : {}),
    // Ensure revision uses LLM prompt variant Revise
    isRevision: true,
  };

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const msg = await readApiError(res);
      return { ok: false, error: msg };
    }

    const data = await res.json().catch(() => ({}));
    const syllabusId = data?.resources?.id ?? data?.id ?? data?.syllabus?.id;
    return { ok: true, syllabusId, message: data?.message || "Revision draft created" };
  } catch (error) {
    return { ok: false, error: String(error) };
  }
}

export async function reviseExistingSyllabus(
  syllabusId: string,
  sourceRepositoryId: string,
  instruction?: string
): Promise<ReviseFromRepositoryState> {
  await requireUser();
  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/syllabus/${encodeURIComponent(syllabusId)}/revise`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: (await headers()).get("cookie") ?? "",
        },
        body: JSON.stringify({ sourceRepositoryId, instruction, isRevision: true }),
      }
    );
    if (!res.ok) {
      const msg = await readApiError(res);
      return { ok: false, error: msg };
    }
    const data = await res.json().catch(() => ({}));
    return { ok: true, syllabusId: data?.resources?.id || syllabusId, message: data?.message };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}
