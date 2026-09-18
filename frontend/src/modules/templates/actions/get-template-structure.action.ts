"use server";

import { headers } from "next/headers";
import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";
import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";

export type GetTemplateStructureResult =
  | {
      success: true;
      structure: TemplateStructure | null;
      lockedFields: LockedFieldsState | null;
      // Seeded rich-text HTML for every variable/loop column, derived from the
      // template's own DOCX. Feeds the Fixed toggle's default.
      defaultFields: LockedFieldsState | null;
      fileHasStructure: boolean;
    }
  | {
      success: false;
      error?: string;
    };

export async function getTemplateStructureAction(
  templateId: string,
): Promise<GetTemplateStructureResult> {
  await requireUser();
  if (!templateId) {
    return { success: false, error: "Template ID is required" };
  }

  try {
    const response = await fetch(
      `${API_BASE_URL}/v1/templates/${templateId}/structure`,
      {
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
        cache: "no-store",
      },
    );

    if (!response.ok) {
      return { success: false, error: "Failed to fetch structure" };
    }

    const data = await response.json();
    return {
      success: true,
      structure: data.structure ?? null,
      lockedFields: data.lockedFields ?? null,
      defaultFields: data.defaultFields ?? null,
      fileHasStructure: Boolean(data.fileHasStructure),
    };
  } catch (err) {
    console.error("Error fetching template structure:", err);
    return { success: false, error: "Network error" };
  }
}
