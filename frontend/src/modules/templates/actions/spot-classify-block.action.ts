"use server";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";

type SpotClassifyResult = {
  blockId: string;
  mode: "static" | "loop" | "variable";
  confidence: number;
  reason: string;
  name: string;
  label: string;
  sectionTitle: string;
  templateRowIndex?: number;
  fields: Array<{ name: string; label: string; cellIndex: number }>;
};

export async function spotClassifyBlockAction({
  templateId,
  blockId,
  tableData,
  semanticStructure,
}: {
  templateId?: string;
  blockId: string;
  tableData?: unknown;
  semanticStructure?: unknown;
}) {
  await requireUser([ROLES.STAFF, ROLES.PC, ROLES.ADMIN]);
  if (!blockId) {
    return {
      success: false,
      errors: { api: ["Block ID is required"] },
    };
  }

  try {
    const url = templateId
      ? `${API_BASE_URL}/v1/templates/${encodeURIComponent(templateId)}/spot-classify`
      : `${API_BASE_URL}/v1/templates/spot-classify`;

    const response = await fetch(url, {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({ blockId, tableData, semanticStructure }),
      cache: "no-store",
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      return {
        success: false,
        errors: errorData.errors || errorData.message || { api: ["Failed to spot-classify block"] },
      };
    }

    const data = (await response.json()) as SpotClassifyResult;
    return {
      success: true,
      data,
    };
  } catch (err) {
    console.error("Network error spot-classifying block:", err);
    return {
      success: false,
      errors: { network: ["Network error occurred while analyzing block"] },
    };
  }
}
