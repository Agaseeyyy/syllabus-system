"use server";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { revalidatePath, updateTag } from "next/cache";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";

export async function deleteRepository(
  id: string,
  _prevState: unknown,
  _formData: FormData,
) {
  await requireUser([ROLES.ADMIN, ROLES.STAFF]);
  try {
    const response = await fetch(
      `${API_BASE_URL}/v1/repository/${encodeURIComponent(id)}`,
      {
        method: "DELETE",
        headers: await authHeaders(),
      },
    );

    if (!response.ok) {
      throw new Error("Failed to delete repository");
    }
    await response.json();

    updateTag("repository");
    revalidatePath("/instructors/repository");
    revalidatePath("/program-chair/repository");
    revalidatePath("/dean-staff/repository");
    revalidatePath("/admin/repository");
    return { success: true };
  } catch (err) {
    console.error(err);

    return {
      success: false,
      errors:
        (err instanceof Error && err.message) ||
        String(err) ||
        "Failed to delete repository",
    };
  }
}
