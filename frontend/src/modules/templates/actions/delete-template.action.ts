"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { REVALIDATE_PATHS } from "@/modules/templates/lib/constants";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";

export async function deleteTemplate(id: string, _prevState: unknown) {
  await requireUser([ROLES.STAFF, ROLES.PC, ROLES.ADMIN]);
  if (!id) {
    return {
      success: false,
      errors: "Template ID is required.",
    };
  }

  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/templates/${id}`,
      {
        method: "DELETE",
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
      },
    );

    if (!response.ok) {
      const contentType = response.headers.get("content-type") ?? "";
      const errorData = contentType.includes("application/json")
        ? await response.json()
        : await response.text();
      console.error("API error:", errorData);
      return {
        success: false,
        errors:
          typeof errorData === "string"
            ? errorData
            : errorData.errors ||
              errorData.message ||
              "Could not delete template. Try again.",
      };
    }

    for (const path of REVALIDATE_PATHS) revalidatePath(path);
    return { success: true };
  } catch (err) {
    console.error("Network error:", err);
    return {
      success: false,
      errors: { network: ["Network error. Check your connection and try again."] },
    };
  }
}
