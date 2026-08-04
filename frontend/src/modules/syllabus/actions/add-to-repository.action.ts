"use server";

import { API_BASE_URL } from "@/shared/lib/config/constants";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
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
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
    });

    if (!res.ok) {
      throw new Error("Failed to add to repository: " + res.statusText);
    }

    await res.json();
    revalidatePath("/instructors/syllabi-list");
    return { success: true };
  } catch (error) {
    console.error(error);
    return {
      success: false,
      errors:
        (error instanceof Error && error.message) ||
        String(error) ||
        "Failed to add to repository",
    };
  }
}
