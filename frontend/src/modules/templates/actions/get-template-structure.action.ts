"use server";

import { requireUser } from "@/shared/lib/auth/require-user";
import { fetchTemplateResource } from "@/modules/templates/utils/fetch-template-resource";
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

  const result = await fetchTemplateResource(templateId, "structure");
  if (!result.ok) {
    return { success: false, error: result.error };
  }

  return {
    success: true,
    structure: (result.data.structure as TemplateStructure | null) ?? null,
    lockedFields:
      (result.data.lockedFields as LockedFieldsState | null) ?? null,
    defaultFields:
      (result.data.defaultFields as LockedFieldsState | null) ?? null,
    fileHasStructure: Boolean(result.data.fileHasStructure),
  };
}
