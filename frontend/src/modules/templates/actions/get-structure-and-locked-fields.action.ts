"use server";

import { headers } from "next/headers";

export async function getStructureAndLockedFields(id: string) {
  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/templates/${id}/structure`,
      {
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
      },
    );

    if (!response.ok) {
      const errorData = await response.json();
      console.error("API error:", errorData);
      return {
        success: false,
        errors: errorData.errors ||
          errorData.message || { api: ["Failed to fetch template structure"] },
      };
    }

    const responseData = await response.json();
    return {
      success: true,
      structure: responseData.structure,
      lockedFields: responseData.lockedFields,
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
