"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { REVALIDATE_PATH } from "@/modules/templates/lib/constants";
import { requireUser } from "@/shared/lib/auth/require-user";

/**
 * Apply AI classification to a template.
 * Updates the template structure with suggested tags.
 */
export async function applyTagsToTemplate(
  templateId: string,
  classification: unknown,
) {
  await requireUser();
  if (!templateId) {
    return {
      success: false,
      errors: { api: ["Template ID is required"] },
    };
  }

  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/templates/${templateId}/apply-tags`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: (await headers()).get("cookie") ?? "",
        },
        body: JSON.stringify({ classification }),
      },
    );

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      console.error("API error:", errorData);
      return {
        success: false,
        errors: errorData.errors ||
          errorData.message || { api: ["Failed to apply tags"] },
      };
    }

    revalidatePath(REVALIDATE_PATH);
    return { success: true };
  } catch (err) {
    console.error("Network error:", err);
    return {
      success: false,
      errors: { network: ["Network error occurred"] },
    };
  }
}
