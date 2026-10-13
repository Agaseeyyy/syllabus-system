"use server";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import type { SyllabusContents } from "../types/syllabus";

export type SdgContentMapping = { section: string; field: string; rowIndex?: number;
  sourceText: string; content: string; ids: string[]; metadata: string };

export async function mapSdgContent(id: string, contents: SyllabusContents) {
  await requireUser();
  try {
    const response = await fetch(`${API_BASE_URL}/v1/syllabus/${encodeURIComponent(id)}/sdg-mapping`, {
      method: "POST", headers: await authHeaders(), body: JSON.stringify({ contents }),
    });
    const result = await response.json();
    if (!response.ok) return { ok: false as const, error: result.message ?? "Could not identify existing SDGs. Retry mapping." };
    return { ok: true as const, mappings: result.mappings as SdgContentMapping[], issues: result.issues as string[] };
  } catch { return { ok: false as const, error: "Could not reach SAM to identify SDG annotations. The original content is unchanged." }; }
}
