"use server";

import { API_BASE_URL } from "@/shared/config/constants";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

export async function deleteRepository(
  id: string,
  prevState: unknown,
  formData: FormData,
) {
  try {
    const response = await fetch(`${API_BASE_URL}/v1/repository/${id}`, {
      method: "DELETE",
      headers: await headers(),
    });

    if (!response.ok) {
      throw new Error("Failed to delete repository");
    }
    const json = await response.json();

    revalidatePath("/instructors/repository");
    return {
      success: true,
      message: json.message ?? "Repository deleted successfully",
    };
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