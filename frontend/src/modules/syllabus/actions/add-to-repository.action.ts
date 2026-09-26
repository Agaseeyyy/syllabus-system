"use server";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { revalidatePath, updateTag } from "next/cache";
import { requireUser } from "@/shared/lib/auth/require-user";

export async function addToRepository(prevState: unknown, formData: FormData) {
  await requireUser();
  const ids = formData
    .getAll("ids")
    .filter((id): id is string => typeof id === "string");

  try {
    const res = await fetch(`${API_BASE_URL}/v1/repository`, {
      method: "PATCH",
      body: JSON.stringify({ ids }),
      headers: await authHeaders(),
    });

    if (!res.ok) {
      throw new Error("Could not add to repository. " + res.statusText);
    }

    await res.json();
    updateTag("repository");
    // An archived/repository copy also appears in includeArchived syllabus lists.
    updateTag("syllabus");
    revalidatePath("/instructors/syllabi-list");
    revalidatePath("/instructors/repository");
    revalidatePath("/dean-staff/repository");
    revalidatePath("/program-chair/repository");
    revalidatePath("/admin/repository");
    return { success: true };
  } catch (error) {
    console.error(error);
    return {
      success: false,
      errors:
        (error instanceof Error && error.message) ||
        String(error) ||
        "Could not add to repository. Try again.",
    };
  }
}
