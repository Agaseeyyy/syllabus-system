"use server";

import { headers } from "next/headers";
import { requireUser } from "@/shared/lib/auth/require-user";

/**
 * Analyze a DOCX template using AI.
 * Returns semantic structure + classification suggestions.
 */
export async function analyzeTemplate(prevState: unknown, formData: FormData) {
  await requireUser();
  const file = formData.get("file");

  if (!(file instanceof File) || file.size === 0) {
    return {
      success: false,
      errors: { file: ["File is required for analysis"] },
    };
  }

  const apiFormData = new FormData();
  apiFormData.append("file", file);

  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/templates/analyze`,
      {
        method: "POST",
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
        body: apiFormData,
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
