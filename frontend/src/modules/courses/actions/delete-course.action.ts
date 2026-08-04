"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/lib/config/constants";
import { requireUser } from "@/shared/lib/auth/require-user";

export async function deleteCourseById(
  courseId: string,
  _prev: unknown,
  _formData: FormData,
) {
  await requireUser();
  if (!courseId) {
    return { success: false, errors: "Missing course id" };
  }

  try {
    const res = await fetch(`${API_BASE_URL}/v1/courses/${courseId}`, {
      method: "DELETE",
      headers: await headers(),
    });

    if (!res.ok) {
      const errorData = await res.json();
      return {
        success: false,
        errors: errorData.errors || errorData.message || "Failed to delete course",
      };
    }

    revalidatePath("/instructors/courses");
    revalidatePath("/dean-staff/courses");
    revalidatePath("/program-chair/courses");
    return { success: true };
  } catch (e) {
    return { success: false, errors: String(e) };
  }
}
