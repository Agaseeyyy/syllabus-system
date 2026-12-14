"use server";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import type { AnnotationDimensionConfig } from "@syllabus-system/shared";

type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string; fieldErrors?: { path: string; message: string }[] };

async function readJson(response: Response) {
  return response.json().catch(() => ({}));
}

/** The chair's own program: the settings API lists exactly what they can read. */
async function resolveProgram(): Promise<{ id: string; name: string } | null> {
  const response = await fetch(`${API_BASE_URL}/v1/settings/programs`, { headers: await authHeaders() });
  if (!response.ok) return null;
  const programs = (await response.json()) as { id: string; name: string }[];
  return programs[0] ?? null;
}

type AnnotationSettingsData = {
  programId: string;
  programName: string;
  revision: number;
  dimensions: AnnotationDimensionConfig[];
  overflow: boolean;
  dropped: number;
};

async function fetchAnnotationSettings(
  programId: string,
  programName: string,
): Promise<ApiResult<AnnotationSettingsData>> {
  const response = await fetch(`${API_BASE_URL}/v1/settings/annotations/programs/${programId}`, {
    headers: await authHeaders(),
  });
  const data = await readJson(response);
  if (!response.ok) return { ok: false, error: data.message ?? "Could not load highlight settings." };
  return {
    ok: true,
    data: {
      programId,
      programName,
      revision: data.revision ?? 0,
      dimensions: data.dimensions ?? [],
      overflow: data.overflow === true,
      dropped: Number(data.dropped ?? 0),
    },
  };
}

export async function loadAnnotationSettings(): Promise<ApiResult<AnnotationSettingsData>> {
  await requireUser();
  try {
    const program = await resolveProgram();
    if (!program) return { ok: false, error: "No program is assigned to your account." };
    return await fetchAnnotationSettings(program.id, program.name);
  } catch {
    return { ok: false, error: "Could not reach the server to load highlight settings." };
  }
}

/** Highlight dimensions for one program (draft rendering, review footer). */
export async function loadAnnotationSettingsForProgram(
  programId: string,
): Promise<ApiResult<AnnotationSettingsData>> {
  await requireUser();
  try {
    return await fetchAnnotationSettings(programId, "");
  } catch {
    return { ok: false, error: "Could not reach the server to load highlight settings." };
  }
}

export async function saveAnnotationSettings(
  programId: string,
  dimensions: AnnotationDimensionConfig[],
): Promise<ApiResult<{ revision: number; dimensions: AnnotationDimensionConfig[] }>> {
  await requireUser();
  try {
    const response = await fetch(`${API_BASE_URL}/v1/settings/annotations/programs/${programId}`, {
      method: "PATCH",
      headers: await authHeaders(),
      body: JSON.stringify({ dimensions }),
    });
    const data = await readJson(response);
    if (!response.ok) {
      return { ok: false, error: data.message ?? "Could not save highlight settings.", fieldErrors: data.fieldErrors };
    }
    return { ok: true, data: { revision: data.revision ?? 0, dimensions: data.dimensions ?? dimensions } };
  } catch {
    return { ok: false, error: "Could not reach the server to save highlight settings." };
  }
}

