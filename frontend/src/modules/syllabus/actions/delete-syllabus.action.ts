"use server";

import { revalidatePath, updateTag } from "next/cache";
import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";

export async function deleteSyllabus(ids: string[]): Promise<void> {
  await requireUser();
  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus/`, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body: JSON.stringify(ids),
    });

    if (!res.ok) {
      throw new Error(`API Error: ${res.statusText}`);
    }
  } catch (error) {
    console.error(error);
  }

  revalidatePath("/instructors/syllabi-list");
  updateTag("syllabus");
}
