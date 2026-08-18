"use server";

import { headers } from "next/headers";
import { Agent, setGlobalDispatcher } from "undici";
import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";

// Configure global undici dispatcher to allow up to 30-minute timeouts for local LLM processing
setGlobalDispatcher(new Agent({ headersTimeout: 1800000, bodyTimeout: 1800000 }));

export async function analyzeTemplateById(templateId: string) {
  await requireUser();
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
      },
    );

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      console.error("API error:", errorData);
      return {
        success: false,
        errors: errorData.errors ||
          errorData.message || { api: ["Failed to analyze template"] },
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
