"use server";

import { headers } from "next/headers";

export async function getLockedFields(id: string) {
  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/templates/${id}/locked-fields`,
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
          errorData.message || { api: ["Failed to fetch locked fields"] },
      };
    }

    const responseData = await response.json();
    return {
      success: true,
      lockedFields: responseData.lockedFields,
    };
  } catch (err) {
    console.error("Network error:", err);
    return {
      success: false,
      errors: { network: ["Network error occurred"] },
    };
  }
}
