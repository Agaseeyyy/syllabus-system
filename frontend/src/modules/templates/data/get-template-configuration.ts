import "server-only";

import { authHeaders } from "@/shared/lib/auth-headers";
import { API_BASE_URL } from "@/shared/lib/api";

import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";

export type TemplateConfigurationInitial = {
  structure: TemplateStructure | null;
  lockedFields: LockedFieldsState | null;
  // Seeded rich-text HTML for every variable/loop column, derived from the
  // template's own DOCX. The Fixed toggle reads this for fields the user
  // never locked. Sync with /structure's response shape.
  defaultFields: LockedFieldsState | null;
  fileHasStructure: boolean;
};

export type TemplateConfigurationResult =
  | ({ success: true } & TemplateConfigurationInitial)
  | { success: false; errors: Record<string, string[]> };

export async function getTemplateConfiguration(
  id: string,
): Promise<TemplateConfigurationResult> {
  try {
    const response = await fetch(`${API_BASE_URL}/v1/templates/${id}/structure`, {
      headers: await authHeaders(),
    });

    if (!response.ok) {
      const errorData = await response.json();
      console.error("API error:", errorData);
      return {
        success: false,
        errors:
          errorData.errors ||
          errorData.message || { api: ["Failed to fetch template structure"] },
      };
    }

    const responseData = await response.json();
    return {
      success: true,
      structure: responseData.structure,
      lockedFields: responseData.lockedFields,
      defaultFields: responseData.defaultFields,
      fileHasStructure: responseData.fileHasStructure,
    };
  } catch (err) {
    console.error("Network error:", err);
    return {
      success: false,
      errors: { network: ["Network error occurred"] },
    };
  }
}
