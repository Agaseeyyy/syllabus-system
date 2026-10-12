import "server-only";

import { authHeaders } from "@/shared/lib/auth-headers";
import { API_BASE_URL } from "@/shared/lib/api";

import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import type {
  TemplateChoiceList,
  TemplateStructure,
} from "@/modules/templates/types/template-structure";

export type TemplateConfigurationInitial = {
  structure: TemplateStructure | null;
  lockedFields: LockedFieldsState | null;
  // Seeded rich-text HTML for every variable/loop column, derived from the
  // template's own DOCX. The Fixed toggle reads this for fields the user
  // never locked. Sync with /structure's response shape.
  defaultFields: LockedFieldsState | null;
  fileHasStructure: boolean;
  selectionLists: TemplateChoiceList[];
};

export type TemplateConfigurationResult =
  | ({ success: true } & TemplateConfigurationInitial)
  | { success: false; errors: Record<string, string[]> };

export async function getTemplateConfiguration(
  id: string,
): Promise<TemplateConfigurationResult> {
  try {
    const headers = await authHeaders();
    const [response, listsResponse] = await Promise.all([
      fetch(`${API_BASE_URL}/v1/templates/${id}/structure`, { headers }),
      fetch(`${API_BASE_URL}/v1/settings/choice-catalogs`, { headers }),
    ]);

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
    const catalogs: {
      key: string;
      label: string;
      archived?: boolean;
      programId?: string | null;
      options?: { label: string; archived?: boolean }[];
    }[] = listsResponse.ok ? await listsResponse.json() : [];
    const listsByKey = new Map<string, TemplateChoiceList>();
    if (Array.isArray(catalogs)) {
      for (const catalog of catalogs) {
        const activeOptions = (catalog.options ?? []).filter((option) => !option.archived);
        const candidate: TemplateChoiceList = {
          key: catalog.key,
          label: catalog.label,
          archived: catalog.archived,
          scope: catalog.programId ? "program" : "shared",
          optionCount: activeOptions.length,
          optionPreview: activeOptions.slice(0, 3).map((option) => option.label),
        };
        const current = listsByKey.get(candidate.key);
        if (
          !current ||
          (current.archived && !candidate.archived) ||
          (current.scope === "program" && candidate.scope === "shared" && current.archived === candidate.archived)
        ) {
          listsByKey.set(candidate.key, candidate);
        }
      }
    }
    return {
      success: true,
      structure: responseData.structure,
      lockedFields: responseData.lockedFields,
      defaultFields: responseData.defaultFields,
      fileHasStructure: responseData.fileHasStructure,
      selectionLists: [...listsByKey.values()].sort((left, right) => left.label.localeCompare(right.label)),
    };
  } catch (err) {
    console.error("Network error:", err);
    return {
      success: false,
      errors: { network: ["Network error occurred"] },
    };
  }
}
