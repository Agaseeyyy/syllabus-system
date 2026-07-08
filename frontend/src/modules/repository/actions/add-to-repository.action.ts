"use server";

import { API_BASE_URL } from "@/shared/config/constants";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

export async function addToRepository(prevState: unknown, formData: FormData) {
  const ids = formData
    .getAll("ids")
    .filter((id): id is string => typeof id === "string");

  console.log("test", ids);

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

    const json = await res.json();
    revalidatePath("/instructors/syllabi-list");
    return {
      success: true,
      message: json.message ?? "Syllabus added to repository successfully",
    };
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