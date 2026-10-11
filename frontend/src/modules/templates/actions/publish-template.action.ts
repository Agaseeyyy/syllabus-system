"use server";

import { revalidatePath, revalidateTag, updateTag } from "next/cache";

import { REVALIDATE_PATHS } from "@/modules/templates/lib/constants";
import { parseApiErrors } from "@/modules/templates/utils/api-errors";
import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";

export async function publishTemplate(id: string, _prevState: unknown) {
  await requireUser([ROLES.STAFF, ROLES.PC, ROLES.ADMIN]);
  if (typeof id !== "string" || !id.trim()) {
    return { success: false, errors: { api: ["Template ID is required."] } };
  }

  try {
    const response = await fetch(`${API_BASE_URL}/v1/templates/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: await authHeaders(),
      body: JSON.stringify({ status: "active" }),
    });
    if (!response.ok) {
      return { success: false, errors: await parseApiErrors(response, "Could not publish this template.") };
    }

    updateTag("templates");
    updateTag("syllabus");
    revalidateTag("templates", "max");
    for (const path of REVALIDATE_PATHS) revalidatePath(path);
    return { success: true };
  } catch (error) {
    console.error("Template publication failed:", error);
    return { success: false, errors: { api: ["Could not publish this template. Check your connection and try again."] } };
  }
}
