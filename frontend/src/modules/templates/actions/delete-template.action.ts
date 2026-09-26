"use server";

import { revalidatePath, revalidateTag, updateTag } from "next/cache";

import { REVALIDATE_PATHS } from "@/modules/templates/lib/constants";
import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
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
      `${API_BASE_URL}/v1/templates/${encodeURIComponent(id)}`,
      {
        method: "DELETE",
        headers: await authHeaders(),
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

    // revalidatePath alone does not bust the "use cache" template reads, so
    // bust the tag too: updateTag for read-your-own-writes, "max" profile for
    // background convergence in other sessions.
    updateTag("templates");
    updateTag("syllabus");
    revalidateTag("templates", "max");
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
