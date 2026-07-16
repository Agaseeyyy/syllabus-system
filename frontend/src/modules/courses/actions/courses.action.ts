"use server";

import {
  classesFromInstructorCourseForm,
  InstructorCourseFormSchema,
} from "@syllabus-system/shared";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import type {
  InstructorCourse,
  ProgramOption,
} from "@/modules/courses/types";

export type DeleteCourseState =
  | undefined
  | { success: true }
  | { success: false; errors: string };

function hourFromFormEntry(v: FormDataEntryValue | null): number {
  const s = String(v ?? "").trim();
  if (s === "") return 0;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

export async function submitCourseForm(prevState: unknown, formData: FormData) {
  const raw = {
    courseCode: String(formData.get("courseCode") ?? "").trim(),
    title: String(formData.get("title") ?? "").trim(),
    units: String(formData.get("units") ?? "").trim(),
    lectureHours: String(formData.get("lectureHours") ?? "").trim(),
    labHours: String(formData.get("labHours") ?? "").trim(),
    onlineHours: String(formData.get("onlineHours") ?? "").trim(),
    courseDescription: String(formData.get("courseDescription") ?? "").trim(),
    prerequisites: String(formData.get("prerequisites") ?? "").trim(),
    courseId: String(formData.get("courseId") ?? "").trim(),
  };

  const candidate = {
    courseCode: raw.courseCode,
    title: raw.title,
    units: raw.units,
    lectureHours: hourFromFormEntry(raw.lectureHours),
    labHours: hourFromFormEntry(raw.labHours),
    onlineHours: hourFromFormEntry(raw.onlineHours),
    courseDescription: raw.courseDescription || undefined,
    prerequisites: raw.prerequisites || undefined,
  };

  const validated = InstructorCourseFormSchema.safeParse(candidate);

  if (!validated.success) {
    return {
      errors: validated.error.flatten().fieldErrors,
      formData: raw,
    };
  }

  const body = validated.data;
  const classes = classesFromInstructorCourseForm(body);

  const isEditing = !!raw?.courseId;
  if (isEditing) {
    const courseId = raw.courseId.trim();
    if (!courseId) {
      return {
        errors: { courseId: ["Missing course"] },
        formData: raw,
      };
    }

    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/api/v1/courses/${courseId}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Cookie: (await headers()).get("cookie") ?? "",
          },
          body: JSON.stringify({
            courseCode: body.courseCode,
            title: body.title,
            units: body.units,
            courseDescription: body.courseDescription,
            prerequisites: body.prerequisites,
            classes,
          }),
        },
      );

      if (!res.ok) {
        const errorData = await res.json();
        console.error("API error:", errorData);
        return {
          success: false,
          errors: errorData.errors ||
            errorData.message || { api: ["Failed to update locked fields"] },
          formData: raw,
        };
      }

      revalidatePath("/instructors/courses");
      return { success: true };
    } catch (e) {
      return {
        success: false,
        errors: { network: ["Network error occurred"] },
        formData: raw,
      };
    }
  }

  // Add
  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/courses`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: (await headers()).get("cookie") ?? "",
        },
        body: JSON.stringify({
          courseCode: body.courseCode,
          title: body.title,
          units: body.units,
          courseDescription: body.courseDescription,
          prerequisites: body.prerequisites,
          classes,
        }),
      },
    );

    if (!res.ok) {
      const errorData = await res.json();
      console.error("API error:", errorData);
      return {
        success: false,
        errors: errorData.errors ||
          errorData.message || { api: ["Failed to create course"] },
          formData: raw,
      };
    }

    revalidatePath("/instructors/courses");
    return { success: true };
  } catch (e) {
    return {
      success: false,
      errors: { network: ["Network error occurred"] },
      formData: raw,
    };
  }
}

export async function deleteCourseByIdAction(
  courseId: string,
  _prev: DeleteCourseState,
  _formData: FormData,
): Promise<DeleteCourseState> {
  if (!courseId) {
    return { success: false, errors: "Missing course id" };
  }
  console.log("courseId", courseId);

  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/courses/${courseId}`,
      {
        method: "DELETE",
        headers: await headers(),
      },
    );

    console.log(res);

    if (!res.ok) {
      const errorData = await res.json();
      console.error("API error:", errorData);
      return {
        success: false,
        errors: errorData.errors ||
          errorData.message || { api: ["Failed to delete course"] },
      };
    }

    revalidatePath("/instructors/courses");
    return { success: true };
  } catch (e) {
    return { success: false, errors: String(e) };
  }
}
