"use server";

import { headers } from "next/headers";
import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";
import { parseApiErrors } from "@/modules/templates/utils/api-errors";

export async function analyzeTemplateById(templateId: string) {
  await requireUser([ROLES.STAFF, ROLES.PC, ROLES.ADMIN]);
  if (!templateId) {
    return {
      success: false,
      errors: { api: ["Template ID is required"] },
    };
  }

  try {
    const response = await fetch(
      `${API_BASE_URL}/v1/templates/${templateId}/analyze`,
      {
        method: "POST",
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
        cache: "no-store",
        signal: AbortSignal.timeout(1800000),
      },
    );

    if (!response.ok) {
      return {
        success: false,
        errors: await parseApiErrors(response, "Failed to analyze template"),
      };
    }

    const responseData = await response.json();
    return {
      success: true,
      semanticStructure: responseData.semanticStructure,
      classification: responseData.classification,
    };
  } catch (err) {
    console.error("Network error:", err);
    return {
      success: false,
      errors: { network: ["Network error occurred"] },
    };
  }
}
