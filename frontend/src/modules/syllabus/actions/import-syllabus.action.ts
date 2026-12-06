"use server";

import { updateTag } from "next/cache";
import { headers } from "next/headers";
import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";
import { readApiError } from "@/modules/syllabus/utils/api-error";
import type { ImportProgress } from "@/modules/syllabus/types/import";

export type StartImportResult =
  | { success: true; jobId: string; progress: ImportProgress | null }
  | { success: false; error: string };

export type ImportJobResult =
  | {
      success: true;
      status: "pending" | "running";
      progress: ImportProgress | null;
    }
  | {
      success: true;
      status: "done";
      progress: ImportProgress | null;
      result: unknown;
    }
  | {
      success: true;
      status: "failed";
      progress: ImportProgress | null;
      error: string;
    }
  | { success: false; error: string };

export async function startImportSyllabusAction(formData: FormData): Promise<StartImportResult> {
  await requireUser();

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { success: false, error: "Select a file to import." };
  }
  if (!file.name.toLowerCase().endsWith(".docx") || file.type === "application/pdf") {
    return { success: false, error: "Only .docx files are allowed." };
  }

  const cookieHeader = (await headers()).get("cookie") ?? "";
  try {
    const response = await fetch(`${API_BASE_URL}/v1/syllabus/import?async=true`, {
      method: "POST",
      headers: { Cookie: cookieHeader },
      body: formData,
      cache: "no-store",
      signal: AbortSignal.timeout(180000),
    });

    if (!response.ok) {
      return {
        success: false,
        error: (await readApiError(response)) || "Could not start the import. Try again.",
      };
    }

    const data = await response.json().catch(() => ({}));
    if (!data?.jobId) {
      return { success: false, error: "Could not start the import. Try again." };
    }
    return {
      success: true,
      jobId: data.jobId,
      progress: (data.progress as ImportProgress | undefined) ?? null,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      error: message || "Network error while uploading. Check your connection and try again.",
    };
  }
}

export async function getImportSyllabusJobAction(jobId: string): Promise<ImportJobResult> {
  await requireUser();
  const cookieHeader = (await headers()).get("cookie") ?? "";

  try {
    const response = await fetch(
      `${API_BASE_URL}/v1/syllabus/import/${encodeURIComponent(jobId)}`,
      {
        headers: { Cookie: cookieHeader },
        cache: "no-store",
        signal: AbortSignal.timeout(30000),
      },
    );

    if (!response.ok) {
      return {
        success: false,
        error: (await readApiError(response)) || "Could not read import progress.",
      };
    }

    const data = await response.json().catch(() => ({}));
    const progress = (data?.progress as ImportProgress | undefined) ?? null;
    if (data?.status === "done") {
      updateTag("syllabus");
      return { success: true, status: "done", progress, result: data.result ?? null };
    }
    if (data?.status === "failed") {
      return {
        success: true,
        status: "failed",
        progress,
        error: data.error || "Import failed. Please try again.",
      };
    }
    return {
      success: true,
      status: data?.status === "pending" ? "pending" : "running",
      progress,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return { success: false, error: message || "Could not read import progress." };
  }
}
